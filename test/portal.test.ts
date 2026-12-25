import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { grantAccess } from '../src/access.ts';
import { saveClient, saveReport, saveScan } from '../src/client.ts';
import { noData } from '../src/data/import.ts';
import { askAuthority, loadAuthority } from '../src/data/authority.ts';
import type { ScanFile } from '../src/output.ts';
import { readAmount, listPayments } from '../src/payments.ts';
import { approve, buildReport } from '../src/report/report.ts';
import { dueClients, nextScan } from '../src/schedule.ts';
import { createApp } from '../src/web/app.ts';
import { SAMPLE } from '../src/web/sample.ts';
import { listEnquiries } from '../src/website.ts';
import { clientInput } from './fake-site.ts';
import { MemoryStore } from './memory-store.ts';

const NAMES = ['STRIPE_SECRET_KEY', 'OPEN_PAGERANK_KEY'];
const old = NAMES.map((n) => process.env[n]);
before(() => NAMES.forEach((n) => delete process.env[n]));
after(() => NAMES.forEach((n, i) => (old[i] === undefined ? delete process.env[n] : (process.env[n] = old[i]))));

const HOST = 'https://seology.test';
const scanFile = (site: string, startedAt: string): ScanFile => ({
  tool: 'x', version: '1', startedAt, finishedAt: startedAt, input: clientInput(site), pages: [],
  coverage: { site, pagesVisited: 1, pagesRead: 1, pagesNeedingJavaScript: 0, knownPagesNotVisited: [], stoppedEarly: null, robots: { url: '', state: 'found', detail: '' }, sitemapFiles: [], redirects: [] },
  findings: SAMPLE.problems.flatMap((p) => p.items.map((i) => ({ check: p.check, status: 'problem' as const, ...i, url: site }))),
});

/** An app with an owner, and one browser per person. */
async function setUp(outside?: typeof fetch) {
  const store = new MemoryStore();
  const app = createApp({ store, setupCode: 'code', start: async () => {}, saveKeys: null, workDir: null, ...(outside && { outside }) });
  const person = (address = '1.1.1.1') => {
    const jar = new Map<string, string>();
    return async (at: string, form?: Record<string, string>) => {
      const res = await app(new Request(HOST + at, { headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(form && { origin: HOST }) }, ...(form && { method: 'POST', body: new URLSearchParams(form) }) }), address);
      const set = /^(\w+)=([^;]*)/.exec(res.headers.get('set-cookie') ?? '');
      if (set) jar.set(set[1]!, set[2]!);
      return { status: res.status, to: res.headers.get('location'), html: await res.text(), headers: res.headers, jar };
    };
  };
  const owner = person();
  await owner('/setup', { code: 'code', password: 'correct horse battery' });
  return { store, app, person, owner };
}

async function withReport(store: MemoryStore, site: string, id: string, name = '2026-12-01T10-00-00') {
  await saveClient(store, id, clientInput(site));
  await saveReport(store, id, name, approve(buildReport(scanFile(site, '2026-12-01T09:00:00.000Z'), noData())));
  return name;
}

test('a client sees only what was shared, of their own site only', async () => {
  const { store, person, owner } = await setUp();
  const mine = await withReport(store, 'https://anna.test/', 'anna-test');
  const other = await withReport(store, 'https://ben.test/', 'ben-test', '2026-12-02T10-00-00');
  await owner(`/clients/ben-test/reports/${other}/share`, { version: 'paid' });
  const password = /<code>([a-z0-9-]{19})<\/code>/.exec((await owner('/clients/anna-test/access/grant', {})).html)![1]!;
  assert.doesNotMatch((await owner('/clients/anna-test/access')).html, new RegExp(password), 'shown once');

  const anna = person('2.2.2.2');
  assert.match((await anna('/client')).html, /Client login/);
  assert.equal((await anna('/client/login', { site: 'anna.test', password: 'wrong' })).status, 401);
  assert.equal((await anna('/client/login', { site: 'ben.test', password })).status, 401);
  const inside = await anna('/client/login', { site: 'www.anna.test', password });
  assert.equal(inside.to, '/client');
  assert.match(inside.headers.get('set-cookie')!, /Path=\/client; HttpOnly; SameSite=Lax; .*Secure/);

  assert.match((await anna('/client')).html, /No report yet/);
  assert.equal((await anna(`/client/reports/${mine}`)).status, 303, 'approved, but not shared');
  await owner(`/clients/anna-test/reports/${mine}/share`, { version: 'free' });
  assert.match((await anna('/client')).html, /Do this first/);
  assert.match((await anna(`/client/reports/${mine}`)).html, /The full report shows each one/);
  assert.equal((await anna(`/client/reports/${other}`)).status, 303, 'another client’s report');
  for (const at of ['/', '/clients/anna-test', '/settings', '/live?ids=anna-test', '/clients/anna-test/export/findings.csv']) assert.equal((await anna(at)).to, '/login', at);

  await owner(`/clients/anna-test/reports/${mine}/edit`, { 'P1.title': 'Something else' });
  assert.match((await anna('/client')).html, /No report yet/, 'an edited report is a draft again');

  const { jar } = await anna('/client');
  const [, until, mark] = jar.get('client')!.split('.');
  jar.set('client', `ben-test.${until}.${mark}`);
  assert.match((await anna('/client')).html, /Client login/, 'the cookie is only good for one client');
  jar.set('client', `anna-test.${until}.${mark}`);
  await grantAccess(store, 'anna-test');
  assert.match((await anna('/client')).html, /Client login/, 'a new password ends old logins');
});

test('guessing a client password is slowed down', async () => {
  const { store, person } = await setUp();
  await withReport(store, 'https://anna.test/', 'anna-test');
  const password = await grantAccess(store, 'anna-test');
  const guess = person('3.3.3.3');
  for (let i = 0; i < 5; i++) await guess('/client/login', { site: 'anna.test', password: `x${i}` });
  assert.match((await guess('/client/login', { site: 'anna.test', password })).html, /Too many/);
});

test('payments: test mode only, believed only when Stripe confirms them, and they open the full report', async () => {
  const sent: { url: string; body: URLSearchParams | null }[] = [];
  const session = { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1', status: 'open', payment_status: 'unpaid', amount_total: 4950, currency: 'gbp', livemode: false, metadata: {} as Record<string, string> };
  const { store, person, owner } = await setUp(async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.stripe\.com\/v1\/checkout\/sessions/);
    sent.push({ url: String(url), body: (init?.body as URLSearchParams) ?? null });
    if (init?.body) session.metadata = { payment: (init.body as URLSearchParams).get('metadata[payment]')! };
    return Response.json(session);
  });
  const report = await withReport(store, 'https://anna.test/', 'anna-test');
  const ask = { text: 'Full report', amount: '49.50', currency: 'GBP', report };
  process.env.STRIPE_SECRET_KEY = 'sk_live_real';
  assert.match((await owner('/clients/anna-test/access')).html, /not a Stripe test key/);
  await owner('/clients/anna-test/access/ask', ask);
  const [payment] = await listPayments(store, 'anna-test');
  assert.equal(payment!.amount, 4950);

  const anna = person('2.2.2.2');
  await anna('/client/login', { site: 'anna.test', password: await grantAccess(store, 'anna-test') });
  assert.doesNotMatch((await anna('/client')).html, /<button[^>]*>Pay</);
  assert.equal((await anna(`/client/pay/${payment!.id}`, {})).status, 400);
  assert.equal(sent.length, 0, 'a live key never reaches Stripe');

  process.env.STRIPE_SECRET_KEY = 'sk_test_made_up';
  assert.match((await anna(`/client/reports/${report}`)).html, /The full report shows/, 'the free one until it is paid');
  assert.equal((await anna(`/client/pay/${payment!.id}`, {})).to, session.url);
  assert.equal(sent[0]!.body!.get('line_items[0][price_data][unit_amount]'), '4950');
  assert.doesNotMatch(String(sent[0]!.body), /anna/, 'the client is not named');
  assert.match((await anna('/client')).headers.get('content-security-policy')!, /form-action 'self' https:\/\/checkout\.stripe\.com/);
  await anna(`/client/pay/${payment!.id}`, {});
  assert.equal(sent.filter((s) => s.body).length, 1, 'pressing twice leads to the same page');

  await anna(`/client?paid=${payment!.id}`);
  assert.equal((await listPayments(store, 'anna-test'))[0]!.paidAt, null, 'the address alone proves nothing');
  Object.assign(session, { status: 'complete', payment_status: 'paid', amount_total: 1 });
  await anna(`/client?paid=${payment!.id}`);
  assert.equal((await listPayments(store, 'anna-test'))[0]!.paidAt, null, 'another amount does not count');
  session.amount_total = 4950;
  assert.match((await anna(`/client?paid=${payment!.id}`)).html, /49\.50 was paid in test mode/);
  assert.match((await anna(`/client/reports/${report}`)).html, /Fix list, in order/);
  await owner('/clients/anna-test/access/withdraw', { payment: payment!.id });
  assert.equal((await listPayments(store, 'anna-test')).length, 1, 'a paid one stays on record');
});

test('amounts are read exactly', () => {
  assert.deepEqual(['49', '49.50', '1,200.00', '0.99', '49.5', '4,95', '-5', '1e3', '100000.01'].map(readAmount), [4900, 4950, 120000, null, null, null, null, null, null]);
});

test('the public website shows nothing until published, then only what the owner entered', async () => {
  const { store, person, owner } = await setUp();
  const visitor = person('4.4.4.4');
  assert.equal((await visitor('/')).to, '/login');
  assert.match((await visitor('/robots.txt')).html, /Disallow: \/\n/);
  const form = { name: 'North <b>SEO', email: 'hello@north.test', prices: 'Check = £49 = One report', published: 'yes' };
  assert.match((await owner('/website', { ...form, email: '' })).html, /Enter an email/);
  assert.match((await owner('/website', { ...form, about: 'We guarantee page one.' })).html, /Leave out promises/);
  assert.equal((await owner('/website', form)).status, 303);

  const page = await visitor('/');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('x-robots-tag'), null);
  assert.match(page.html, /£49/);
  assert.doesNotMatch(page.html, /<b>SEO|\bAbout /);
  assert.match((await visitor('/robots.txt')).html, /Disallow: \/client\n[^]*Sitemap: https:\/\/seology\.test\/sitemap\.xml/);
  assert.match((await visitor('/sample')).html, /everything found about it are made up/);
  assert.match((await visitor('/privacy')).html, /hello@north\.test/);
  assert.match((await owner('/')).html, /Add your first client/, 'the owner still gets the dashboard');

  assert.match((await visitor('/ask', { name: 'Eve', email: 'nope', site: 'eve.test' })).html, /Enter your email/);
  await visitor('/ask', { name: 'Bot', email: 'b@bot.test', site: 'bot.test', company: 'x' });
  assert.equal((await listEnquiries(store)).length, 0);
  assert.equal((await visitor('/ask', { name: 'Eve <i>', email: 'eve@eve.test', site: 'eve.test', message: 'Hi' })).to, '/?sent=1#ask');
  const seen = (await owner('/website')).html;
  assert.match(seen, /eve@eve\.test/);
  assert.doesNotMatch(seen, /<i>/);
  await owner('/website/remove', { id: (await listEnquiries(store))[0]!.id });
  assert.equal((await listEnquiries(store)).length, 0);
  for (let i = 0; i < 31; i++) await visitor('/ask', { name: 'A', email: 'a@a.test', site: 'a.test' });
  assert.equal((await listEnquiries(store)).length, 30, 'a flood is stopped');
});

test('scheduled scans: due after a week or month, with a day between failed tries', async () => {
  const store = new MemoryStore();
  const now = Date.parse('2026-12-20T05:00:00Z');
  const add = async (id: string, scanEvery: 'week' | 'month' | undefined, scanned?: string) => {
    await saveClient(store, id, clientInput(`https://${id}.test/`, scanEvery && { scanEvery }));
    if (scanned) await saveScan(store, id, scanFile(`https://${id}.test/`, scanned));
  };
  await add('weekly-due', 'week', '2026-12-13T05:20:00.000Z');
  await add('weekly-fresh', 'week', '2026-12-16T05:00:00.000Z');
  await add('monthly-due', 'month', '2026-11-01T05:00:00.000Z');
  await add('never', 'month');
  await add('by-hand', undefined, '2026-01-01T05:00:00.000Z');
  assert.deepEqual(await dueClients(store, now), ['never', 'monthly-due', 'weekly-due']);
  const input = clientInput('https://x.test/', { scanEvery: 'week' });
  assert.equal(nextScan(input, undefined, { status: 'failed', startedAt: '2026-12-20T05:00:00Z' }), Date.parse('2026-12-21T05:00:00Z'));
});

test('the live answer tells how scans stand, and nothing else', async () => {
  const { store, owner } = await setUp();
  await saveClient(store, 'anna-test', clientInput('https://anna.test/'));
  assert.deepEqual(JSON.parse((await owner('/live?ids=anna-test,../owner')).html), { 'anna-test': { state: '', line: '' } });
  await owner('/clients/anna-test/scan', {});
  assert.match((JSON.parse((await owner('/live?ids=anna-test')).html) as Record<string, { state: string }>)['anna-test']!.state, /^running /);
  assert.match((await owner('/')).html, /data-live=.*Scanning now/s);
});

test('links from other sites: files are recognised, and a lost page becomes a finding', async () => {
  const { store, owner } = await setUp();
  const site = 'https://anna.test/';
  await saveClient(store, 'anna-test', clientInput(site, { competitors: ['https://www.ben.test/'] }));
  const scan = scanFile(site, '2026-12-01T09:00:00.000Z');
  const page = { unreadable: null, inSitemap: false, title: 'x', description: null, h1: [], words: 5, noindex: false, canonicals: [] };
  await saveScan(store, 'anna-test', { ...scan, pages: [{ ...page, url: site, status: 200 }, { ...page, url: `${site}gone`, status: 404 }] });
  assert.match((await owner('/clients/anna-test/links')).html, /No links yet/);
  const files = {
    'a.csv': 'Site,Linking pages,Target pages\nblog.test,"1,200",3\nnews.test,4,1\n', 'b.csv': 'Target page,Incoming links,Linking sites\nhttps://anna.test/gone,12,5\nhttps://anna.test/,9,2\n',
    'c.csv': 'Linking page,Last crawled\nhttps://blog.test/a,2026-10-02\nhttps://news.test/b,2026-11-05\n',
  };
  for (const [n, body] of Object.entries(files)) await store.put(`clients/anna-test/imports/${n}`, body);
  const { html } = await owner('/clients/anna-test/links');
  assert.match(html, /1,200/);
  assert.match(html, /No, HTTP 404/);
  assert.match((await owner('/clients/anna-test')).html, /Links from other sites lead to pages that do not load/);

  process.env.OPEN_PAGERANK_KEY = 'made-up';
  let body = '';
  await askAuthority(store, 'anna-test', [site, 'https://www.ben.test/'], async (_, init) => {
    body = String(init!.body);
    return Response.json({ as_of: '2026-06-01', results: [{ domain: 'anna.test', found: true, open_page_rank: 2.5, rank: 9, referring_domains: 31 }, { domain: 'ben.test', found: false, open_page_rank: null }] });
  });
  assert.deepEqual(JSON.parse(body), { domains: ['anna.test', 'ben.test'], include_history: false });
  assert.deepEqual((await loadAuthority(store, 'anna-test'))!.sites.map((s) => s.linkingSites), [31, null]);
  await assert.rejects(askAuthority(store, 'anna-test', [site], async () => new Response('', { status: 403 })), /one internet address only/);
});
