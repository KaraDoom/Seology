import { clearClientCookie, clientCookie, clientLogin, whichClient } from '../access.ts';
import { clientId, listReports, loadClient, loadReport, parseSite, saveReport } from '../client.ts';
import { APP_NAME } from '../config.ts';
import { checkPayment, listPayments, money, paymentsOff, startPayment, type Payment } from '../payments.ts';
import { esc, freeReport, paidReport, route, routeHtml, verdict, type Report } from '../report/html.ts';
import { topActions } from '../report/problems.ts';
import type { Store } from '../store.ts';
import type { ClientInput } from '../types.ts';
import { host, layout, note, stampDate } from './views.ts';

export interface Answers {
  reply(body: string, status?: number, headers?: Record<string, string>): Response;
  go(to: string, headers?: Record<string, string>): Response;
  fields(req: Request): Promise<Record<string, string>>;
}

/** Only an approved report that you shared may be opened, and only the version you chose. */
const open = (r: Report) => (r.approvedAt ? (r.shared ?? null) : null);

/** Opens the full report that belongs to a payment. */
export async function openPaid(store: Store, id: string, p: Payment): Promise<void> {
  const report = p.paidAt && p.report ? await loadReport(store, id, p.report) : null;
  if (report && report.shared !== 'paid') await saveReport(store, id, p.report!, { ...report, shared: 'paid' });
}

/** The pages for clients who log in: the reports you shared with them and what you asked them to pay. */
export async function portal(req: Request, url: URL, store: Store, address: string, outside: typeof fetch, { reply, go, fields }: Answers): Promise<Response> {
  const post = req.method === 'POST';
  const secure = url.protocol === 'https:';
  const page = (title: string, body: string, status = 200, inside = false) => reply(layout(title, inside ? `<form method="post" action="/client/logout" class="leave"><button class="plain">Log out</button></form>${body}` : body, null), status);
  const login = (faults: string[] = [], site = '') => page('Client login', `<div class="narrow"><h1>Client login</h1><p class="soft">For clients who received a password from their consultant.</p>${note(faults)}
<form method="post" action="/client/login" class="sheet"><div class="field"><label for="site">Your website</label><input type="text" id="site" name="site" value="${esc(site)}" placeholder="example.com" autocomplete="username" required></div>
<div class="field"><label for="password">Password</label><input type="password" id="password" name="password" autocomplete="current-password" required></div><button class="main">Log in</button></form></div>`, faults.length ? 401 : 200);

  if (url.pathname === '/client/login') {
    if (!post) return go('/client');
    const form = await fields(req);
    const site = parseSite(form.site ?? '');
    const id = site && clientId(site);
    const result = await clientLogin(store, id, form.password ?? '', address);
    return result.ok && id ? go('/client', { 'set-cookie': await clientCookie(store, id, secure) }) : login([result.ok ? 'Try again.' : result.reason], form.site);
  }
  if (url.pathname === '/client/logout' && post) return go('/client', { 'set-cookie': clearClientCookie() });

  const id = await whichClient(store, req.headers.get('cookie'));
  const input = id && (await loadClient(store, id));
  if (!id || !input) return url.pathname === '/client' ? login() : go('/client');
  const [, , kind, name] = url.pathname.split('/');
  const names = await listReports(store, id);

  if (!post && kind === 'reports' && name && names.includes(name)) {
    const report = await loadReport(store, id, name);
    const version = report && open(report);
    if (report && version) return reply(version === 'paid' ? paidReport(report) : freeReport(report));
  }
  if (post && kind === 'pay' && name) {
    try {
      const to = await startPayment(store, id, name, `${url.origin}/client`, outside);
      return go(to ?? `/client?paid=${encodeURIComponent(name)}`);
    } catch (err) {
      return home([err instanceof Error ? err.message : String(err)]);
    }
  }
  return url.pathname === '/client' && !post ? home([]) : go('/client');

  async function home(faults: string[]): Promise<Response> {
    let done = '';
    const back = url.searchParams.get('paid');
    if (back && !post) {
      const paid = await checkPayment(store, id!, back, outside).catch(() => null);
      if (paid?.paidAt) {
        await openPaid(store, id!, paid);
        done = note([`${money(paid)} was paid in test mode. No money moved.`], false);
      } else if (paid) faults.push('Stripe has not confirmed this payment yet. Open this page again in a minute.');
    }
    const [all, payments] = await Promise.all([Promise.all(names.map(async (n) => ({ name: n, report: await loadReport(store, id!, n) }))), listPayments(store, id!)]);
    const shared = all.flatMap((r) => (r.report && open(r.report) ? [{ name: r.name, report: r.report }] : []));
    return page(host((input as ClientInput).siteUrl), portalHome(input as ClientInput, shared, payments, faults, done), faults.length && post ? 400 : 200, true);
  }
}

function portalHome(input: ClientInput, reports: { name: string; report: Report }[], payments: Payment[], faults: string[], done: string): string {
  const [latest] = reports;
  const steps = latest && route(latest.report);
  const todo = payments.filter((p) => !p.paidAt);
  const off = paymentsOff();
  // The short report names one thing to do, so this page does not say more than that.
  const first = latest ? topActions(latest.report.problems.filter((p) => !p.check.startsWith('competitor_')), latest.report.shared === 'paid' ? 3 : 1) : [];
  return `<div class="head"><div><h1>${esc(host(input.siteUrl))}</h1><p class="soft">What your consultant has shared with you</p></div></div>${note(faults)}${done}
${latest && steps ? `<section class="card"><header><h2>Can Google find your site?</h2><p class="verdict">${verdict(steps)}</p></header>${routeHtml(steps)}</section>
<section class="card"><header><h2>${first.length > 1 ? 'Do these first' : 'Do this first'}</h2><p>From the report of ${esc(stampDate(latest.name))}</p></header>${first.length ? `<ol class="first">${first.map((p) => `<li><b>${esc(p.title)}</b><p>${esc(p.action)}</p></li>`).join('')}</ol>` : '<p>The checks that could be made found nothing to fix.</p>'}<a class="button main" href="/client/reports/${latest.name}" target="_blank">Open the ${latest.report.shared === 'paid' ? 'full' : 'short'} report</a></section>`
    : '<section class="card"><h2>No report yet</h2><p>You will find a report here once your consultant shares one.</p></section>'}
${todo.length ? `<section class="card"><header><h2>To pay</h2><p>${off ? 'Payment is not available at the moment.' : 'Test mode. No real money moves.'}</p></header><div class="scroll"><table class="short"><tbody>${todo.map((p) => `<tr><td><b>${esc(p.text)}</b>${p.report ? '<small>Opens the full report</small>' : ''}</td><td class="num">${esc(money(p))}</td><td class="num">${off ? '' : `<form method="post" action="/client/pay/${p.id}"><button class="main" data-busy="Opening Stripe">Pay</button></form>`}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
${reports.length > 1 || payments.some((p) => p.paidAt) ? `<section class="card"><header><h2>Earlier</h2></header><ul class="found">${reports.slice(1).map((r) => `<li><a href="/client/reports/${r.name}" target="_blank">Report of ${esc(stampDate(r.name))}</a></li>`).join('')}${payments.filter((p) => p.paidAt).map((p) => `<li>${esc(p.text)}<span>${esc(money(p))}, paid in test mode</span></li>`).join('')}</ul></section>` : ''}
<p class="soft small">Reports are made with ${esc(APP_NAME)}. They list likely reasons and promise no ranking.</p>`;
}
