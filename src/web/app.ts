import { APP_NAME } from '../config.ts';
import { deleteClient, importsPrefix, isClientId, isStamp, listClients, listReports, listScans, loadClient, loadReport, loadScan, clientId, readForm, saveClient, saveReport } from '../client.ts';
import { compareScans } from '../compare.ts';
import { findingsCsv } from '../data/csv.ts';
import { importData, noData } from '../data/import.ts';
import { buildSections } from '../data/sections.ts';
import { askAuthority, loadAuthority } from '../data/authority.ts';
import { Clone, deleteClones, deleteFix, isFixName, listFixes, loadFix, readAnswers, saveFix, type GitHubOptions, type Workspace } from '../fixes/engine.ts';
import { HostedRepo } from '../fixes/hosted.ts';
import { readLogin, WordPress, wordpressKey } from '../fixes/wordpress.ts';
import { grantAccess, loadAccess, removeAccess } from '../access.ts';
import { claimJob, failJob, JOB_KINDS, makeReport, readJob, runJob, type JobKind } from '../job.ts';
import { aiModel, buildRequest, estimate } from '../report/ai.ts';
import { freeReport, paidReport } from '../report/html.ts';
import { addPayment, checkPayment, CURRENCIES, listPayments, paymentsOff, readAmount, removePayment } from '../payments.ts';
import { approve, buildReport, wordingFaults } from '../report/report.ts';
import { nextScan } from '../schedule.ts';
import type { Store } from '../store.ts';
import { history } from '../summary.ts';
import type { ClientInput } from '../types.ts';
import { addEnquiry, listEnquiries, loadWebsite, readWebsite, removeEnquiry, saveWebsite, type Website } from '../website.ts';
import { CSS, JS } from './assets.ts';
import { Auth, MIN_PASSWORD, same } from './auth.ts';
import { clientsPage, competitorsPage, overviewPage, pagesPage } from './dashboard.ts';
import * as more from './more.ts';
import { openPaid, portal } from './portal.ts';
import { SAMPLE } from './sample.ts';
import { FAVICON, privacyPage, sitePage, type AskState } from './site.ts';
import * as view from './views.ts';

export interface AppOptions {
  store: Store;
  /** Needed once, to choose the first password. */
  setupCode: string | null;
  /** Starts a scan or an AI report and returns without waiting for it. */
  start: (kind: 'scan' | 'report', id: string, origin: string) => Promise<void>;
  /** Saves keys. null where keys come from the hosting settings. */
  saveKeys: ((keys: Record<string, string>) => Promise<void>) | null;
  /** Folder for clones of client repositories. null where fixes go through GitHub alone, without building the site. */
  workDir: string | null;
  github?: GitHubOptions;
  /** Reaches WordPress, Stripe and Open PageRank. Replaced in tests. */
  outside?: typeof fetch;
  /** What still has to be set before scans run by themselves. */
  scheduleNeeds?: string;
  /** Remembers the public website for a minute, so that visitors do not use up a storage limit. */
  memory?: SiteMemory;
}

export interface SiteMemory {
  site: Website | null;
  until: number;
}
const REMEMBER_MS = 60_000;

export type App = (req: Request, address: string) => Promise<Response>;

const MAX_UPLOAD = 20_000_000;
const KEYS = [
  { name: 'PAGESPEED_API_KEY', label: 'PageSpeed Insights', hint: 'Free. For mobile speed. <a href="https://developers.google.com/speed/docs/insights/v5/get-started" target="_blank" rel="noreferrer">Get a key</a>.' },
  { name: 'GEMINI_API_KEY', label: 'Gemini', hint: 'Free. For AI wording in reports. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a key</a>. To move to the paid tier, turn on billing for this key at Google. Nothing changes here.' },
  { name: 'STRIPE_SECRET_KEY', label: 'Stripe, test mode', hint: 'Free. For payment requests. Only a key that starts with sk_test_ is used. <a href="https://docs.stripe.com/keys" target="_blank" rel="noreferrer">Where to find it</a>.' },
  { name: 'OPEN_PAGERANK_KEY', label: 'Open PageRank', hint: 'Free. Counts the websites that link to a client and to competitors. A free key works from one internet address only, so not on Vercel or Netlify. <a href="https://keywordseverywhere.com/openpagerank/" target="_blank" rel="noreferrer">Get a key</a>.' },
  { name: 'GITHUB_TOKEN', label: 'GitHub', hint: 'For private repositories and for opening pull requests. Give it access to client repositories only, with Contents and Pull requests set to read and write.' },
];

/** Pages hold no script of their own and load nothing from elsewhere. Reports carry their styles inside. */
const HEADERS = {
  'content-security-policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex',
};

const reply = (body: string, status = 200, type = 'text/html; charset=utf-8', headers: Record<string, string> = {}) => new Response(body, { status, headers: { ...HEADERS, 'content-type': type, ...headers } });
const go = (to: string, headers: Record<string, string> = {}) => reply('', 303, 'text/plain', { location: to, ...headers });
const text = (err: unknown) => (err instanceof Error ? err.message : String(err));

class NotFound extends Error {}

export function createApp(options: AppOptions): App {
  const { store } = options;
  const auth = new Auth(store);
  const outside = options.outside ?? fetch;
  const memory = options.memory ?? { site: null, until: 0 };
  const website = async (): Promise<Website> => {
    if (!memory.site || Date.now() > memory.until) Object.assign(memory, { site: await loadWebsite(store), until: Date.now() + REMEMBER_MS });
    return memory.site!;
  };
  const page = (title: string, body: string, status = 200, place: view.Place = { at: 'clients' }) => reply(view.layout(title, body, place), status);
  const problemPage = (title: string, words: string, status: number) => page(title, view.message(title, words), status, null);

  async function handle(req: Request, address: string): Promise<Response> {
    const url = new URL(req.url);
    const post = req.method === 'POST';
    if (!post && req.method !== 'GET' && req.method !== 'HEAD') return problemPage('Not allowed', 'This kind of request is not supported.', 405);
    if (url.pathname === '/app.css') return reply(CSS, 200, 'text/css; charset=utf-8');
    if (url.pathname === '/favicon.svg') return reply(FAVICON, 200, 'image/svg+xml', { 'cache-control': 'public, max-age=86400' });
    if (url.pathname === '/app.js') return reply(JS, 200, 'text/javascript; charset=utf-8');

    // Another website cannot send forms here in your name.
    if (post) {
      const from = req.headers.get('origin');
      if (!from || !URL.canParse(from) || new URL(from).host !== url.host) return problemPage('Not allowed', 'This form was sent from another website.', 403);
      if (Number(req.headers.get('content-length') ?? 0) > MAX_UPLOAD) return problemPage('Too large', 'Upload up to 20 MB at once.', 413);
    }
    const secure = url.protocol === 'https:';
    if (/^\/client(?:\/|$)/.test(url.pathname)) {
      // The form that starts a payment leads to Stripe's own page.
      const headers = { 'content-security-policy': HEADERS['content-security-policy'].replace("form-action 'self'", "form-action 'self' https://checkout.stripe.com") };
      return portal(req, url, store, address, outside, { reply: (body, status, extra) => reply(body, status, undefined, { ...headers, ...extra }), go, fields });
    }
    const loggedIn = await auth.isLoggedIn(req.headers.get('cookie'));

    const open = await publicPage(req, url, post, loggedIn);
    if (open) return open;
    // Strangers trying random addresses get this far without the store being read.
    if (!loggedIn && !['/', '/setup', '/login'].includes(url.pathname)) return go('/login');
    if (!loggedIn && !(await auth.hasOwner())) return setup(req, url, post, secure);
    if (url.pathname === '/setup') return go('/');
    if (url.pathname === '/login') {
      if (loggedIn) return go('/');
      if (!post) return page('Log in', view.loginPage(), 200, null);
      const form = await fields(req);
      const result = await auth.login(form.password ?? '', address);
      return result.ok ? go('/', { 'set-cookie': await auth.cookie(secure) }) : page('Log in', view.loginPage([result.reason]), 401, null);
    }
    if (!loggedIn) return go('/login');
    if (url.pathname === '/logout' && post) return go('/login', { 'set-cookie': auth.clearCookie() });
    if (url.pathname === '/') return home();
    if (url.pathname === '/live') return live(url);
    if (url.pathname === '/new') return add(req, post, url);
    if (url.pathname === '/website' || url.pathname.startsWith('/website/')) return websitePages(req, url, post);
    if (url.pathname === '/settings') return settings(req, url, post);
    if (url.pathname === '/settings/password' && post) return changePassword(req, address, secure);
    const [, root, id, ...rest] = url.pathname.split('/');
    if (root !== 'clients' || !id || !isClientId(id)) throw new NotFound();
    // Asked for again and again while work runs, so it reads nothing else.
    if (rest[0] === 'jobs' && !post) {
      const kind = JOB_KINDS.find((k) => k === rest[1]);
      const job = kind && (await readJob(store, id, kind));
      if (!job) throw new NotFound();
      return reply(JSON.stringify({ status: job.status, lines: job.lines }), 200, 'application/json');
    }
    const input = await loadClient(store, id);
    if (!input) throw new NotFound();
    return client(req, url, post, id, input, rest);
  }

  /** Pages for anyone, once the owner has published them. null for every other address. */
  async function publicPage(req: Request, url: URL, post: boolean, loggedIn: boolean): Promise<Response | null> {
    const at = url.pathname;
    if (!['/', '/sample', '/privacy', '/ask', '/robots.txt', '/sitemap.xml'].includes(at)) return null;
    if (at === '/' && loggedIn) return null;
    const site = await website();
    const shown = (body: string, status = 200, type?: string) => {
      const answer = reply(body, status, type);
      answer.headers.delete('x-robots-tag');
      return answer;
    };
    if (at === '/robots.txt') return shown(site.published ? `User-agent: *\nDisallow: /client\nDisallow: /login\nDisallow: /setup\n\nSitemap: ${url.origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n', 200, 'text/plain; charset=utf-8');
    // The owner can look at all of it before it is published.
    if (!site.published && !loggedIn) return null;
    if (at === '/sitemap.xml') return shown(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/privacy'].map((p) => `  <url><loc>${url.origin}${p}</loc></url>`).join('\n')}\n</urlset>\n`, 200, 'application/xml');
    if (at === '/sample') return reply(paidReport(SAMPLE));
    if (at === '/privacy') return shown(privacyPage(site, url.origin));
    if (at === '/') return shown(sitePage(site, url.origin, { faults: [], form: {}, sent: url.searchParams.has('sent') }));
    if (!post) return go('/');
    const form = await fields(req);
    const faults = await addEnquiry(store, form);
    return faults.length ? shown(sitePage(site, url.origin, { faults, form, sent: false } satisfies AskState), 400) : go('/?sent=1#ask');
  }

  /** How the work of each client on the page stands. Reads one small file for each. */
  async function live(url: URL): Promise<Response> {
    const ids = (url.searchParams.get('ids') ?? '').split(',').filter(isClientId).slice(0, 50);
    const jobs = await Promise.all(ids.map(async (id) => [id, await readJob(store, id, 'scan')] as const));
    return reply(JSON.stringify(Object.fromEntries(jobs.map(([id, job]) => [id, { state: view.jobState(job), line: job?.status === 'running' ? (job.lines.at(-1) ?? '') : '' }]))), 200, 'application/json');
  }

  async function websitePages(req: Request, url: URL, post: boolean): Promise<Response> {
    const show = async (site: Website, faults: string[], saved = false) => page('Website', more.websitePage(site, await listEnquiries(store), faults, saved, url.origin), faults.length ? 400 : 200, { at: 'website' });
    if (url.pathname === '/website/preview' && !post) return reply(sitePage(await loadWebsite(store), url.origin, { faults: [], form: {}, sent: false }));
    if (url.pathname === '/website/remove' && post) {
      await removeEnquiry(store, (await fields(req)).id ?? '');
      return go('/website#enquiries');
    }
    if (url.pathname !== '/website') throw new NotFound();
    if (!post) return show(await loadWebsite(store), [], url.searchParams.has('saved'));
    const { site, faults } = readWebsite(await fields(req));
    if (faults.length) return show(site, faults);
    await saveWebsite(store, site);
    memory.until = 0;
    return go('/website?saved=1');
  }

  async function setup(req: Request, url: URL, post: boolean, secure: boolean): Promise<Response> {
    if (url.pathname !== '/setup') return go('/setup');
    if (!options.setupCode) return problemPage('Not set up yet', 'Set SETUP_CODE in the hosting settings to a long random text, then open this page again.', 503);
    if (!post) return page('Set up', view.setupPage([], url.searchParams.get('code') ?? ''), 200, null);
    const form = await fields(req);
    const faults: string[] = [];
    if (!same(form.code?.trim() ?? '', options.setupCode)) faults.push('The setup code is not right.');
    if ((form.password ?? '').length < MIN_PASSWORD) faults.push(`Choose a password of at least ${MIN_PASSWORD} characters.`);
    if (faults.length) return page('Set up', view.setupPage(faults), 400, null);
    await auth.setPassword(form.password!);
    return go('/', { 'set-cookie': await auth.cookie(secure) });
  }

  async function home(): Promise<Response> {
    const rows = await Promise.all((await listClients(store)).map(async (id) => {
      const [input, job, past] = await Promise.all([loadClient(store, id), readJob(store, id, 'scan'), listScans(store, id).then((scans) => history(store, id, scans))]);
      return input && { id, input, job, next: nextScan(input, past.at(-1)?.scan, job), past };
    }));
    const clients = rows.filter((r) => r !== null);
    const waiting = (await website()).published ? (await listEnquiries(store)).length : 0;
    return page('Clients', clients.length ? `<div class="head"><h1>Clients</h1><a class="button main" href="/new">Add client</a></div>${view.liveBox(clients, store.metered === true, `${waiting ? `<p class="note"><a href="/website#enquiries">${waiting} ${waiting === 1 ? 'enquiry' : 'enquiries'} from your website</a></p>` : ''}${clientsPage(clients)}`)}` : view.noClients());
  }

  async function add(req: Request, post: boolean, url: URL): Promise<Response> {
    const show = (input: Partial<ClientInput>, faults: string[]) => page('Add client', `<div class="head"><h1>Add client</h1></div>${view.clientForm('/new', input, faults, true, options.scheduleNeeds)}`, faults.length ? 400 : 200);
    if (!post) return show({ siteUrl: url.searchParams.get('site')?.slice(0, 300) ?? '' }, []);
    const { input, faults } = readForm(await fields(req), today());
    const id = input.siteUrl && clientId(input.siteUrl);
    if (id && !isClientId(id)) faults.push('This website name is too long.');
    else if (id && (await loadClient(store, id))) faults.push('This client is already in your list.');
    if (faults.length || !id) return show(input, faults);
    await saveClient(store, id, input);
    return go(`/clients/${id}`);
  }

  async function settings(req: Request, url: URL, post: boolean, faults: string[] = []): Promise<Response> {
    if (post && options.saveKeys) {
      const form = await fields(req);
      const given = Object.fromEntries(KEYS.flatMap((k) => (form[k.name]?.trim() ? [[k.name, form[k.name]!.trim()]] : [])));
      if (Object.values(given).some((v) => !/^[A-Za-z0-9_.-]{10,300}$/.test(v))) faults.push('That does not look like a key. Copy it again without spaces or quotes.');
      else {
        await options.saveKeys(given);
        return go('/settings?saved=1');
      }
    }
    const keys = KEYS.map((k) => ({ ...k, set: Boolean(process.env[k.name]) }));
    return page('Settings', view.settingsPage(keys, options.saveKeys !== null, faults, url.searchParams.has('saved')), faults.length ? 400 : 200, { at: 'settings' });
  }

  async function changePassword(req: Request, address: string, secure: boolean): Promise<Response> {
    const form = await fields(req);
    const url = new URL('/settings', req.url);
    if ((form.next ?? '').length < MIN_PASSWORD) return settings(req, url, false, [`Choose a password of at least ${MIN_PASSWORD} characters.`]);
    const result = await auth.login(form.current ?? '', address);
    if (!result.ok) return settings(req, url, false, [result.reason]);
    await auth.setPassword(form.next!);
    return go('/settings?saved=1', { 'set-cookie': await auth.cookie(secure) });
  }

  async function client(req: Request, url: URL, post: boolean, id: string, input: ClientInput, [tab = '', name = '', action = '']: string[]): Promise<Response> {
    const at = `/clients/${id}`;
    const scans = await listScans(store, id);
    const latest = scans[0] ? await loadScan(store, id, scans[0]) : null;
    const counts = latest ? { '/pages': latest.pages.length } : {};
    const show = (which: view.Tab, body: string, faults: string[] = [], button = '') =>
      page(view.host(input.siteUrl), view.clientHead(input, button) + body, faults.length ? 400 : 200, { at: 'client', id, name: view.host(input.siteUrl), tab: which, counts });
    const unscanned = '<section class="card"><h2>Not scanned yet</h2><p>Scan the site first. A scan reads up to 100 pages and takes a few minutes.</p></section>';
    const running = async (kind: JobKind) => {
      const job = await readJob(store, id, kind);
      return { now: job, page: job?.status === 'running' ? view.progress(id, job, kind, store.metered ? 10_000 : 1500) : null, failed: job?.status === 'failed' ? [job.error ?? 'It did not finish.'] : [] };
    };
    const begin = async (kind: 'scan' | 'report') => {
      if (!(await claimJob(store, id, kind))) return;
      await options.start(kind, id, url.origin).catch((err: unknown) => failJob(store, id, kind, text(err)));
    };

    switch (`${post ? 'POST' : 'GET'} ${tab}`) {
      case 'GET ': {
        const job = await running('scan');
        if (job.page) return show('', job.page);
        if (!latest) return show('', view.note(job.failed) + unscanned, [], view.scanButton(id, true));
        const [data, past] = await Promise.all([importData(store, importsPrefix(id), latest.coverage.site), history(store, id, scans)]);
        return show('', view.note(job.failed) + view.liveBox([{ id, job: job.now }], store.metered === true, overviewPage(id, latest, buildReport({ ...latest, input }, data), past, data, nextScan(input, scans[0], job.now))), [], view.scanButton(id, false));
      }
      case 'GET pages':
        return show('/pages', latest ? pagesPage(id, latest, buildReport(latest, noData())) : unscanned);
      case 'GET competitors':
        return show('/competitors', latest ? competitorsPage(id, latest) : unscanned);
      case 'GET export': {
        if (!latest || (name !== 'findings.csv' && name !== 'findings.json')) throw new NotFound();
        const csv = name === 'findings.csv';
        return reply(csv ? findingsCsv(latest.findings) : JSON.stringify(latest, null, 2), 200, csv ? 'text/csv; charset=utf-8' : 'application/json', { 'content-disposition': `attachment; filename="${id}-${name}"` });
      }
      case 'GET links':
        return links([]);
      case 'POST links': {
        try {
          await askAuthority(store, id, [input.siteUrl, ...input.competitors], outside);
        } catch (err) {
          return links([text(err)]);
        }
        return go(`${at}/links`);
      }
      case 'GET access':
      case 'POST access':
        return access();
      case 'POST scan':
        await begin('scan');
        return go(at);
      case 'GET compare': {
        if (scans.length < 2) return show('', '<p>Scan the site at least twice to compare.</p>');
        const pick = (key: string, other: string) => (scans.includes(url.searchParams.get(key) ?? '') ? url.searchParams.get(key)! : other);
        const [from, to] = [pick('from', scans[1]!), pick('to', scans[0]!)];
        const [a, b] = await Promise.all([loadScan(store, id, from), loadScan(store, id, to)]);
        return show('', view.comparePage(id, scans, from, to, compareScans(a!, b!)));
      }
      case 'GET data':
        return showData([]);
      case 'POST data':
        return name === 'delete' ? removeData() : upload();
      case 'GET reports':
      case 'POST reports':
        return reports();
      case 'GET fixes':
      case 'POST fixes':
        return fixes();
      case 'GET details':
        return show('/details', view.detailsPage(id, input, [], url.searchParams.has('saved'), options.scheduleNeeds));
      case 'POST details': {
        const { input: next, faults } = readForm({ ...(await fields(req)), siteUrl: input.siteUrl }, today());
        if (faults.length) return show('/details', view.detailsPage(id, next, faults, false, options.scheduleNeeds), faults);
        await saveClient(store, id, next);
        return go(`${at}/details?saved=1`);
      }
      case 'POST delete': {
        if ((await fields(req)).confirm?.trim() !== id) return show('/details', view.detailsPage(id, input, [`Type ${id} to delete this client.`], false, options.scheduleNeeds), ['x']);
        await deleteClient(store, id);
        if (options.saveKeys && process.env[wordpressKey(id)]) await options.saveKeys({ [wordpressKey(id)]: '' });
        if (options.workDir) await deleteClones(options.workDir, id);
        return go('/');
      }
      default:
        throw new NotFound();
    }

    async function showData(faults: string[]): Promise<Response> {
      const site = latest?.coverage.site ?? input.siteUrl;
      const data = await importData(store, importsPrefix(id), site);
      return show('/data', view.dataPage(id, data, buildSections(data, site), faults), faults);
    }

    async function upload(): Promise<Response> {
      const form = await req.formData();
      const files = form.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);
      if (!files.length) return showData(['Choose at least one CSV file.']);
      const wrong = files.filter((f) => !/\.(?:csv|tsv|txt)$/i.test(f.name));
      if (wrong.length) return showData([`${wrong.map((f) => f.name).join(', ')} is not a CSV file. Unzip the download first and upload the CSV files inside.`]);
      for (const f of files) {
        const plain = f.name.replace(/^.*[\\/]/, '').replace(/[^\p{L}\p{N} ._()-]+/gu, '_').replace(/^\.+/, '').slice(-100);
        await store.put(`${importsPrefix(id)}${form.get('previous') === 'yes' && !/previous/i.test(plain) ? 'previous-' : ''}${plain}`, Buffer.from(await f.arrayBuffer()));
      }
      return go(`${at}/data`);
    }

    async function removeData(): Promise<Response> {
      const target = importsPrefix(id) + ((await fields(req)).name ?? '');
      // Only a name that is really in the list is removed.
      if ((await store.list(importsPrefix(id))).includes(target)) await store.delete(target);
      return go(`${at}/data`);
    }

    async function links(faults: string[]): Promise<Response> {
      const [data, authority] = await Promise.all([importData(store, importsPrefix(id), latest?.coverage.site ?? input.siteUrl), loadAuthority(store, id)]);
      return show('/links', more.linksPage(id, data.links, latest, authority, input.competitors.length, Boolean(process.env.OPEN_PAGERANK_KEY), faults), faults);
    }

    async function access(): Promise<Response> {
      const look = async (faults: string[], password: string | null = null) => {
        // Someone may have paid without coming back, so Stripe is asked about those still open.
        const waiting = paymentsOff() ? [] : (await listPayments(store, id)).filter((p) => p.session && !p.paidAt);
        for (const p of waiting) {
          const paid = await checkPayment(store, id, p.id, outside).catch(() => null);
          if (paid) await openPaid(store, id, paid);
        }
        const [granted, payments, names] = await Promise.all([loadAccess(store, id), listPayments(store, id), listReports(store, id)]);
        const all = await Promise.all(names.map(async (n) => ({ name: n, report: await loadReport(store, id, n) })));
        const approved = all.flatMap((r) => (r.report?.approvedAt ? [{ name: r.name, report: r.report }] : []));
        return show('/access', more.accessPage(id, input, granted, password, approved, payments, paymentsOff(), `${url.origin}/client`, faults), faults);
      };
      if (!post) return look([]);
      if (name === 'grant') return look([], await grantAccess(store, id));
      if (name === 'remove') await removeAccess(store, id);
      else if (name === 'ask') {
        const form = await fields(req);
        const amount = readAmount(form.amount ?? '');
        const currency = CURRENCIES.find((c) => c === form.currency);
        const words = (form.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const faults = [...(words ? [] : ['Say what the payment is for.']), ...(amount ? [] : ['Enter an amount from 1 to 100,000, such as 49 or 49.50.']), ...(currency ? [] : ['Choose a currency.'])];
        const report = form.report && isStamp(form.report) ? await loadReport(store, id, form.report) : null;
        if (form.report && !report?.approvedAt) faults.push('Choose a report that is approved.');
        if (faults.length || !amount || !currency) return look(faults);
        await addPayment(store, id, { text: words, amount, currency, report: report ? form.report! : null });
        // Until it is paid, the client sees the short version.
        if (report && !report.shared) await saveReport(store, id, form.report!, { ...report, shared: 'free' });
      } else if (name === 'withdraw') await removePayment(store, id, (await fields(req)).payment ?? '');
      else throw new NotFound();
      return go(`${at}/access`);
    }

    async function reports(): Promise<Response> {
      const list = async (faults: string[]) => {
        const rows = (await Promise.all((await listReports(store, id)).map(async (n) => ({ name: n, report: await loadReport(store, id, n) })))).flatMap((r) => (r.report ? [{ name: r.name, report: r.report }] : []));
        const guess = latest ? estimate(buildRequest(buildReport({ ...latest, input }, await importData(store, importsPrefix(id), latest.coverage.site)))) : null;
        return show('/reports', view.reportsPage(id, rows, latest !== null, { model: aiModel(), keyed: Boolean(process.env.GEMINI_API_KEY), estimate: guess }, faults), post ? faults : []);
      };
      if (!name) {
        if (post) {
          if (!latest) return list(['Scan the site first.']);
          if ((await fields(req)).ai !== 'yes') return go(`${at}/reports/${await makeReport(store, id, null)}`);
          if (!process.env.GEMINI_API_KEY) return list(['No Gemini key is saved. Add one under Settings.']);
          await begin('report');
          return go(`${at}/reports`);
        }
        const job = await running('report');
        return job.page ? show('/reports', job.page) : list(job.failed);
      }
      const report = isStamp(name) ? await loadReport(store, id, name) : null;
      if (!report) throw new NotFound();
      if (!post && action === 'free') return reply(freeReport(report));
      if (!post && action === 'paid') return reply(paidReport(report));
      const one = (r: typeof report, faults: string[]) => show('/reports', view.reportPage(id, name, r, faults), faults);
      if (!post && !action) return one(report, []);
      if (post && action === 'approve') {
        try {
          await saveReport(store, id, name, approve(report));
        } catch (err) {
          return one(report, [text(err)]);
        }
        return go(`${at}/reports/${name}`);
      }
      if (post && action === 'share') {
        const wanted = (await fields(req)).version;
        if (!report.approvedAt) return one(report, ['Approve the report before you share it.']);
        await saveReport(store, id, name, { ...report, shared: wanted === 'free' || wanted === 'paid' ? wanted : null });
        return go(`${at}/reports/${name}`);
      }
      if (post && action === 'edit') {
        const form = await fields(req);
        const read = (ref: string, key: string, old: string) => form[`${ref}.${key}`]?.replace(/\s+/g, ' ').trim() || old;
        const next = {
          ...report, approvedAt: null, shared: null,
          problems: report.problems.map((p) => ({ ...p, title: read(p.ref, 'title', p.title), explanation: read(p.ref, 'explanation', p.explanation), likelyReason: read(p.ref, 'likelyReason', p.likelyReason), action: read(p.ref, 'action', p.action) })),
        };
        const faults = wordingFaults(next.problems);
        if (faults.length) return one(next, faults);
        await saveReport(store, id, name, next);
        return go(`${at}/reports/${name}`);
      }
      throw new NotFound();
    }

    async function fixes(): Promise<Response> {
      const { workDir } = options;
      const key = wordpressKey(id);
      const connected = readLogin(process.env[key]) !== null;
      const choose = (faults: string[]) => show('/fixes', more.connectPage(id, key, options.saveKeys !== null, Boolean(process.env[key]), faults), faults);
      if (post && name === 'connect') {
        const form = await fields(req);
        const login = `${form.user?.trim() ?? ''}:${(form.password ?? '').replace(/\s/g, '')}`;
        if (!options.saveKeys) return choose([`Set ${key} in the hosting settings.`]);
        if (!readLogin(login)) return choose(['Copy the application password from WordPress again. It has 24 letters and digits. It is not the password you log in with.']);
        await options.saveKeys({ [key]: login });
        return go(`${at}/fixes`);
      }
      if (post && name === 'disconnect' && options.saveKeys) {
        await options.saveKeys({ [key]: '' });
        await store.delete(importsPrefix(id).replace(/imports\/$/, 'code/wordpress.gz'));
        return go(`${at}/fixes`);
      }
      if (!input.repoUrl && !connected) return choose([]);
      let clone: Workspace;
      try {
        clone = !input.repoUrl ? new WordPress(store, id, input, outside) : workDir ? new Clone(workDir, id, input.repoUrl, options.github) : new HostedRepo(store, id, input.repoUrl, options.github);
      } catch (err) {
        return choose([text(err)]);
      }
      const kind: view.CodeKind = !input.repoUrl ? 'wordpress' : workDir ? 'clone' : 'hosted';
      const source = input.repoUrl || input.siteUrl;
      const busy = await running('fix');
      if (busy.page && (post || !name)) return post ? go(`${at}/fixes`) : show('/fixes', busy.page);
      const work = async (task: (log: (line: string) => void) => Promise<void>) => {
        if (await claimJob(store, id, 'fix')) {
          const done = runJob(store, id, 'fix', task);
          // Building takes minutes, so on a PC or VPS it carries on after the answer is sent. Without it this takes seconds.
          if (kind !== 'clone') await done;
        }
        return go(`${at}/fixes`);
      };

      if (post && name === 'code') {
        return work(async (log) => {
          log(`Reading ${source}`);
          await clone.refresh();
          if (latest) await clone.proposals(latest);
        });
      }
      const list = async (faults: string[]) => {
        if (!latest) return show('/fixes', '<p>Scan the site first. Fixes are based on the latest scan.</p>');
        const failed = post ? faults : [];
        if (!(await clone.exists())) return show('/fixes', view.getCodePage(id, source, faults, kind), failed);
        const made = await listFixes(store, id);
        try {
          return show('/fixes', view.fixesPage(id, made, await clone.proposals(latest), faults, kind, options.saveKeys !== null), failed);
        } catch (err) {
          return show('/fixes', view.getCodePage(id, source, [text(err)], kind));
        }
      };
      if (!name) {
        if (!post) return list(busy.failed);
        if (!latest || !(await clone.exists())) return go(`${at}/fixes`);
        const form = await fields(req);
        const proposal = (await clone.proposals(latest)).find((p) => p.key === form.key);
        if (!proposal) return list(['That fix is no longer needed.']);
        try {
          const answers = readAnswers(proposal, form);
          // Tried once now, so a wrong answer is reported at once and not after the build.
          proposal.make(answers);
          return await work(async (log) => {
            log(proposal.title);
            await saveFix(store, id, await clone.make(proposal, answers, log));
          });
        } catch (err) {
          return list([text(err)]);
        }
      }
      const fix = isFixName(name) ? await loadFix(store, id, name) : null;
      if (!fix) throw new NotFound();
      if (!post && !action) return show('/fixes', view.fixPage(id, fix, []));
      if (post && action === 'approve') {
        if (Boolean(fix.live) !== (kind === 'wordpress')) return show('/fixes', view.fixPage(id, fix, ['This fix was made for another kind of site. Discard it and make it again.']), ['x']);
        if (!fix.pullRequest) {
          const reason = latest?.findings.find((f) => f.check === fix.check && f.status === 'problem' && f.url === fix.page);
          try {
            await saveFix(store, id, { ...fix, pullRequest: await clone.send(fix, reason ? `${reason.message}\n\nPage: ${reason.url}` : `Page: ${fix.page}`) });
          } catch (err) {
            return show('/fixes', view.fixPage(id, fix, [text(err)]), ['x']);
          }
        }
        return go(`${at}/fixes/${name}`);
      }
      if (post && action === 'undo' && fix.live && fix.pullRequest && !fix.undoneAt) {
        try {
          if (!clone.undo) throw new Error('Connect the WordPress site again first.');
          await clone.undo(fix);
          await saveFix(store, id, { ...fix, undoneAt: new Date().toISOString() });
        } catch (err) {
          return show('/fixes', view.fixPage(id, fix, [text(err)]), ['x']);
        }
        return go(`${at}/fixes/${name}`);
      }
      if (post && action === 'discard' && !fix.pullRequest) {
        await clone.drop(fix);
        await deleteFix(store, id, name);
        return go(`${at}/fixes`);
      }
      throw new NotFound();
    }
  }

  return async (req, address) => {
    try {
      return await handle(req, address);
    } catch (err) {
      if (err instanceof NotFound || err instanceof URIError) return problemPage('Not found', 'There is nothing at this address.', 404);
      console.error(err);
      return problemPage('Something went wrong', `${APP_NAME} could not finish this. ${text(err)}`, 500);
    }
  };
}

const today = () => new Date().toISOString().slice(0, 10);

async function fields(req: Request): Promise<Record<string, string>> {
  return Object.fromEntries([...(await req.formData())].flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])));
}
