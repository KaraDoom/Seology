import { APP_NAME } from '../config.ts';
import { deleteClient, importsPrefix, isClientId, isStamp, listClients, listReports, listScans, loadClient, loadReport, loadScan, clientId, readForm, saveClient, saveReport } from '../client.ts';
import { compareScans } from '../compare.ts';
import { importData } from '../data/import.ts';
import { buildSections } from '../data/sections.ts';
import { Clone, deleteClones, deleteFix, isFixName, listFixes, loadFix, proposalsFor, readAnswers, saveFix, type GitHubOptions } from '../fixes/engine.ts';
import { claimJob, failJob, JOB_KINDS, makeReport, readJob, runJob, type JobKind } from '../job.ts';
import { aiModel, buildRequest, estimate } from '../report/ai.ts';
import { freeReport, paidReport } from '../report/html.ts';
import { approve, buildReport, wordingFaults } from '../report/report.ts';
import type { Store } from '../store.ts';
import type { ClientInput } from '../types.ts';
import { CSS, JS } from './assets.ts';
import { Auth, MIN_PASSWORD, same } from './auth.ts';
import * as view from './views.ts';

export interface AppOptions {
  store: Store;
  /** Needed once, to choose the first password. */
  setupCode: string | null;
  /** Starts a scan or an AI report and returns without waiting for it. */
  start: (kind: 'scan' | 'report', id: string, origin: string) => Promise<void>;
  /** Saves keys. null where keys come from the hosting settings. */
  saveKeys: ((keys: Record<string, string>) => Promise<void>) | null;
  /** Folder for copies of client repositories. null where fixes cannot run. */
  workDir: string | null;
  github?: GitHubOptions;
}

export type App = (req: Request, address: string) => Promise<Response>;

const MAX_UPLOAD = 20_000_000;
const KEYS = [
  { name: 'PAGESPEED_API_KEY', label: 'PageSpeed Insights', hint: 'Free. For mobile speed. <a href="https://developers.google.com/speed/docs/insights/v5/get-started" target="_blank" rel="noreferrer">Get a key</a>.' },
  { name: 'GEMINI_API_KEY', label: 'Gemini', hint: 'Free. For AI wording in reports. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a key</a>. To move to the paid tier, turn on billing for this key at Google. Nothing changes here.' },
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
  const page = (title: string, body: string, status = 200, loggedIn = true) => reply(view.layout(title, body, loggedIn), status);
  const problemPage = (title: string, words: string, status: number, loggedIn = false) => page(title, view.message(title, words), status, loggedIn);

  async function handle(req: Request, address: string): Promise<Response> {
    const url = new URL(req.url);
    const post = req.method === 'POST';
    if (!post && req.method !== 'GET' && req.method !== 'HEAD') return problemPage('Not allowed', 'This kind of request is not supported.', 405);
    if (url.pathname === '/app.css') return reply(CSS, 200, 'text/css; charset=utf-8');
    if (url.pathname === '/app.js') return reply(JS, 200, 'text/javascript; charset=utf-8');

    // Another website cannot send forms here in your name.
    if (post) {
      const from = req.headers.get('origin');
      if (!from || !URL.canParse(from) || new URL(from).host !== url.host) return problemPage('Not allowed', 'This form was sent from another website.', 403);
      if (Number(req.headers.get('content-length') ?? 0) > MAX_UPLOAD) return problemPage('Too large', 'Upload up to 20 MB at once.', 413);
    }
    const secure = url.protocol === 'https:';
    const loggedIn = await auth.isLoggedIn(req.headers.get('cookie'));

    // Strangers trying random addresses get this far without the store being read.
    if (!loggedIn && !['/', '/setup', '/login'].includes(url.pathname)) return go('/login');
    if (!loggedIn && !(await auth.hasOwner())) return setup(req, url, post, secure);
    if (url.pathname === '/setup') return go('/');
    if (url.pathname === '/login') {
      if (loggedIn) return go('/');
      if (!post) return page('Log in', view.loginPage(), 200, false);
      const form = await fields(req);
      const result = await auth.login(form.password ?? '', address);
      return result.ok ? go('/', { 'set-cookie': await auth.cookie(secure) }) : page('Log in', view.loginPage([result.reason]), 401, false);
    }
    if (!loggedIn) return go('/login');
    if (url.pathname === '/logout' && post) return go('/login', { 'set-cookie': auth.clearCookie() });
    if (url.pathname === '/') return home();
    if (url.pathname === '/new') return add(req, post);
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

  async function setup(req: Request, url: URL, post: boolean, secure: boolean): Promise<Response> {
    if (url.pathname !== '/setup') return go('/setup');
    if (!options.setupCode) return problemPage('Not set up yet', 'Set SETUP_CODE in the hosting settings to a long random text, then open this page again.', 503);
    if (!post) return page('Set up', view.setupPage([], url.searchParams.get('code') ?? ''), 200, false);
    const form = await fields(req);
    const faults: string[] = [];
    if (!same(form.code?.trim() ?? '', options.setupCode)) faults.push('The setup code is not right.');
    if ((form.password ?? '').length < MIN_PASSWORD) faults.push(`Choose a password of at least ${MIN_PASSWORD} characters.`);
    if (faults.length) return page('Set up', view.setupPage(faults), 400, false);
    await auth.setPassword(form.password!);
    return go('/', { 'set-cookie': await auth.cookie(secure) });
  }

  async function home(): Promise<Response> {
    const rows = await Promise.all((await listClients(store)).map(async (id) => {
      const [input, job, [latest]] = await Promise.all([loadClient(store, id), readJob(store, id, 'scan'), listScans(store, id)]);
      const scan = latest ? await loadScan(store, id, latest) : null;
      const report = scan && buildReport(scan, { queries: null, pages: null, visits: null, ads: null, files: [] });
      return input && { id, input, job, scan: report && { date: report.scannedAt, problems: report.problems, passed: report.passed } };
    }));
    return page('Clients', view.clientsPage(rows.filter((r) => r !== null)));
  }

  async function add(req: Request, post: boolean): Promise<Response> {
    const show = (input: Partial<ClientInput>, faults: string[]) => page('Add client', `<div class="head"><h1>Add client</h1></div>${view.clientForm('/new', input, faults, true)}`, faults.length ? 400 : 200);
    if (!post) return show({}, []);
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
    return page('Settings', view.settingsPage(keys, options.saveKeys !== null, faults, url.searchParams.has('saved')), faults.length ? 400 : 200);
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
    const show = (which: Parameters<typeof view.clientPage>[2], body: string, faults: string[] = [], button = '') => page(view.host(input.siteUrl), view.clientPage(id, input, which, body, button), faults.length ? 400 : 200);
    const scans = await listScans(store, id);
    const latest = scans[0] ? await loadScan(store, id, scans[0]) : null;
    const running = async (kind: JobKind) => {
      const job = await readJob(store, id, kind);
      return { page: job?.status === 'running' ? view.progress(id, job, kind, store.metered ? 10_000 : 1500) : null, failed: job?.status === 'failed' ? [job.error ?? 'It did not finish.'] : [] };
    };
    const begin = async (kind: 'scan' | 'report') => {
      if (!(await claimJob(store, id, kind))) return;
      await options.start(kind, id, url.origin).catch((err: unknown) => failJob(store, id, kind, text(err)));
    };

    switch (`${post ? 'POST' : 'GET'} ${tab}`) {
      case 'GET ': {
        const job = await running('scan');
        if (job.page) return show('', job.page);
        const body = latest ? view.findingsPage(id, latest, buildReport({ ...latest, input }, await importData(store, importsPrefix(id), latest.coverage.site)), scans) : '<p>This site has not been scanned yet. A scan of 100 pages takes a few minutes.</p>';
        return show('', view.note(job.failed) + body, [], view.scanButton(id, !latest));
      }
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
        return show('/details', view.detailsPage(id, input, [], url.searchParams.has('saved')));
      case 'POST details': {
        const { input: next, faults } = readForm({ ...(await fields(req)), siteUrl: input.siteUrl }, today());
        if (faults.length) return show('/details', view.detailsPage(id, next, faults, false), faults);
        await saveClient(store, id, next);
        return go(`${at}/details?saved=1`);
      }
      case 'POST delete': {
        if ((await fields(req)).confirm?.trim() !== id) return show('/details', view.detailsPage(id, input, [`Type ${id} to delete this client.`], false), ['x']);
        await deleteClient(store, id);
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
      if (post && action === 'edit') {
        const form = await fields(req);
        const read = (ref: string, key: string, old: string) => form[`${ref}.${key}`]?.replace(/\s+/g, ' ').trim() || old;
        const next = {
          ...report, approvedAt: null,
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
      if (!options.workDir) return show('/fixes', '<section class="sheet"><h2 style="margin-top:0">Not available on this copy</h2><p>Fixes need Git and room to build the client’s site, which this kind of hosting does not offer. Run the tool on your PC or a VPS to use them. Everything else works here.</p></section>');
      if (!input.repoUrl) return show('/fixes', `<section class="sheet"><h2 style="margin-top:0">Add the repository</h2><p>Fixes work on Next.js sites kept on GitHub. Add the address of the client’s repository first.</p><a class="button main" href="${at}/details">Open details</a></section>`);
      const clone = new Clone(options.workDir, id, input.repoUrl, options.github);
      const busy = await running('fix');
      if (busy.page && (post || !name)) return post ? go(`${at}/fixes`) : show('/fixes', busy.page);
      // Git work takes a while, so it carries on after the answer is sent. This only happens on a PC or VPS.
      const work = async (task: (log: (line: string) => void) => Promise<void>) => {
        if (await claimJob(store, id, 'fix')) void runJob(store, id, 'fix', task);
        return go(`${at}/fixes`);
      };

      if (post && name === 'code') {
        return work(async (log) => {
          log(`Getting the code of ${input.repoUrl}`);
          await clone.refresh();
          clone.site();
        });
      }
      const list = (faults: string[]) => {
        if (!latest) return show('/fixes', '<p>Scan the site first. Fixes are based on the latest scan.</p>');
        if (!clone.exists()) return show('/fixes', view.getCodePage(id, input.repoUrl!, faults), post ? faults : []);
        return listFixes(store, id).then((made) => {
          try {
            return show('/fixes', view.fixesPage(id, made, proposalsFor(clone, latest), faults), post ? faults : []);
          } catch (err) {
            return show('/fixes', view.getCodePage(id, input.repoUrl!, [text(err)]));
          }
        });
      };
      if (!name) {
        if (!post) return list(busy.failed);
        if (!latest || !clone.exists()) return go(`${at}/fixes`);
        const form = await fields(req);
        const proposal = proposalsFor(clone, latest).find((p) => p.key === form.key);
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
