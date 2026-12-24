import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import type { Ask } from '../src/report/ai.ts';
import { FileStore } from '../src/store.ts';
import { createApp } from '../src/web/app.ts';
import { Auth } from '../src/web/auth.ts';
import { startServer } from '../src/web/server.ts';
import { EXPORTS } from './fake-data.ts';
import { FAULTY, serve, type FakeSite } from './fake-site.ts';
import { MemoryStore } from './memory-store.ts';

const PASSWORD = 'correct horse battery';
const LIMITS = { maxPages: 100, delayMs: 1, timeoutMs: 2000, maxBytes: 200_000 };

/** Behaves like one person's browser: keeps the cookie and sends the Origin header. */
class Browser {
  cookie = '';
  base: string;
  address: string;
  constructor(base: string, address = '10.0.0.1') {
    this.base = base;
    this.address = address;
  }
  async open(at: string, form?: Record<string, string> | FormData, headers: Record<string, string> = {}) {
    const body = form && (form instanceof FormData ? form : new URLSearchParams(form));
    const res = await fetch(this.base + at, { method: form ? 'POST' : 'GET', redirect: 'manual', headers: { cookie: this.cookie, 'x-forwarded-for': this.address, ...(form && { origin: this.base }), ...headers }, ...(body && { body }) });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    return { status: res.status, to: res.headers.get('location'), html: await res.text(), headers: res.headers };
  }
  async wait(at: string) {
    for (let i = 0; i < 400; i++) {
      const job = JSON.parse((await this.open(at)).html) as { status: string };
      if (job.status !== 'running') return job.status;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('The work never finished.');
  }
}

describe('the web app on a PC or VPS', () => {
  let dir: string;
  let site: FakeSite;
  let running: Awaited<ReturnType<typeof startServer>>;
  let me: Browser;
  let id: string;
  const ask: Ask = async () => ({ text: JSON.stringify({ problems: [{ ref: 'P1', title: 'A warm title', explanation: 'Something was found.', likelyReason: 'This may matter.', action: 'Ask your developer.' }] }), inputTokens: 10, outputTokens: 10 });
  const oldKey = process.env.GEMINI_API_KEY;

  before(async () => {
    delete process.env.GEMINI_API_KEY;
    dir = await mkdtemp(path.join(tmpdir(), 'seology-'));
    site = await serve(FAULTY);
    running = await startServer({ dataDir: path.join(dir, 'data'), envFile: path.join(dir, '.env'), port: 0, trustProxy: true, scan: { client: LIMITS, competitor: LIMITS }, ask });
    me = new Browser(running.url);
    id = `localhost-${new URL(site.origin).port}`;
  });
  after(async () => {
    running.server.close();
    running.server.closeAllConnections();
    await site.close();
    await rm(dir, { recursive: true, force: true });
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
  });

  test('the first password needs the setup code', async () => {
    assert.equal((await me.open('/')).to, '/setup');
    assert.match((await me.open('/setup', { code: 'wrong', password: PASSWORD })).html, /setup code is not right/);
    assert.match((await me.open('/setup', { code: running.setupCode, password: 'short' })).html, /at least 12/);
    assert.equal((await me.open('/setup', { code: running.setupCode, password: PASSWORD })).to, '/');
    assert.equal((await me.open('/setup', { code: running.setupCode, password: 'another password' })).to, '/', 'works only once');
  });
  test('nothing is shown without logging in, and guessing is slowed down', async () => {
    const stranger = new Browser(running.url, '10.0.0.2');
    for (const at of ['/', '/settings', `/clients/${id}`, '/new']) assert.equal((await stranger.open(at)).to, '/login', at);
    for (let i = 0; i < 5; i++) assert.match((await stranger.open('/login', { password: `guess ${i}` })).html, /not right/);
    assert.match((await stranger.open('/login', { password: PASSWORD })).html, /Too many/);
    stranger.cookie = `login=${Date.now() + 1e9}.${'0'.repeat(64)}`;
    assert.equal((await stranger.open('/')).to, '/login', 'a made-up cookie is refused');
  });
  test('forms sent from other websites are refused', async () => {
    assert.equal((await me.open('/new', { siteUrl: 'example.com' }, { origin: 'https://evil.test' })).status, 403);
  });
  test('pages forbid outside scripts and are not stored', async () => {
    const { headers } = await me.open('/');
    assert.match(headers.get('content-security-policy')!, /default-src 'none'.*script-src 'self'/);
    assert.equal(headers.get('cache-control'), 'no-store');
  });
  test('a client without permission is not added', async () => {
    assert.match((await me.open('/new', { siteUrl: site.origin, businessType: 'plumber', city: 'Leeds' })).html, /given permission/);
    assert.equal(site.log.length, 0);
  });
  test('add, scan and read the findings', async () => {
    const form = { siteUrl: site.origin, businessType: 'plumber', city: 'Leeds', targetSearches: 'boiler repair', permission: 'yes' };
    assert.equal((await me.open('/new', form)).to, `/clients/${id}`);
    assert.match((await me.open('/new', form)).html, /already in your list/);
    await me.open(`/clients/${id}/scan`, {});
    assert.equal(await me.wait(`/clients/${id}/jobs/scan`), 'done');
    const { html } = await me.open(`/clients/${id}`);
    assert.match(html, /noindex/);
    assert.match(html, /Likely reason/);
    assert.match((await me.open('/')).html, new RegExp(id.replace('-', ':')));
  });
  test('upload exports, and only CSV files', async () => {
    const send = (name: string, body: string) => {
      const form = new FormData();
      form.append('files', new File([body], name));
      return me.open(`/clients/${id}/data`, form);
    };
    assert.match((await send('export.zip', 'x')).html, /not a CSV/);
    assert.equal((await send('../../../owner.csv', EXPORTS['search-console/Queries.csv']!)).status, 303);
    const { html } = await me.open(`/clients/${id}/data`);
    assert.match(html, /<td>owner\.csv<\/td>/);
    assert.match(html, /plumber leeds/);
    assert.ok(await new FileStore(path.join(dir, 'data')).get(`clients/${id}/imports/owner.csv`));
  });
  test('reports stay a draft until approved, and refuse promises', async () => {
    const at = (await me.open(`/clients/${id}/reports`, {})).to!;
    assert.match((await me.open(`${at}/paid`)).html, /DRAFT/);
    assert.match((await me.open(`${at}/edit`, { 'P1.action': 'We guarantee the first page.' })).html, /promises/);
    await me.open(`${at}/edit`, { 'P1.title': 'My own title' });
    await me.open(`${at}/approve`, {});
    const { html } = await me.open(`${at}/paid`);
    assert.doesNotMatch(html, /DRAFT/);
    assert.match(html, /My own title/);
  });
  test('AI wording needs a key, which is saved but never shown', async () => {
    assert.match((await me.open(`/clients/${id}/reports`, { ai: 'yes' })).html, /No Gemini key/);
    assert.equal((await me.open('/settings', { GEMINI_API_KEY: 'made-up-key-123456' })).status, 303);
    assert.match(await readFile(path.join(dir, '.env'), 'utf8'), /^GEMINI_API_KEY=made-up-key-123456$/m);
    assert.doesNotMatch((await me.open('/settings')).html, /made-up-key/);
    await me.open(`/clients/${id}/reports`, { ai: 'yes' });
    assert.equal(await me.wait(`/clients/${id}/jobs/report`), 'done');
    assert.match((await me.open(`/clients/${id}/reports`)).html, /Gemini, checked/);
  });
  test('deleting a client removes everything kept about it', async () => {
    assert.match((await me.open(`/clients/${id}/delete`, { confirm: 'no' })).html, /to delete this client/);
    await me.open(`/clients/${id}/delete`, { confirm: id });
    assert.deepEqual(await new FileStore(path.join(dir, 'data')).list('clients/'), []);
  });
  test('a new password ends other logins', async () => {
    const old = me.cookie;
    assert.equal((await me.open('/settings/password', { current: PASSWORD, next: 'a brand new password' })).status, 303);
    assert.equal((await me.open('/')).status, 200);
    me.cookie = old;
    assert.equal((await me.open('/')).to, '/login');
  });
});

test('a hosted copy starts work elsewhere, shows no key fields and says fixes are missing', async () => {
  const store = new MemoryStore();
  const started: string[] = [];
  const options = { store, start: async (kind: string, id: string) => void started.push(`${kind} ${id}`), saveKeys: null, workDir: null };
  const open = (app: ReturnType<typeof createApp>, at: string, cookie = '', form?: Record<string, string>) =>
    app(new Request(`https://seology.test${at}`, { headers: { cookie, ...(form && { origin: 'https://seology.test' }) }, ...(form && { method: 'POST', body: new URLSearchParams(form) }) }), '1.2.3.4');
  assert.equal((await open(createApp({ ...options, setupCode: null }), '/setup')).status, 503);

  const app = createApp({ ...options, setupCode: 'the code' });
  const set = (await open(app, '/setup', '', { code: 'the code', password: PASSWORD })).headers.get('set-cookie')!;
  assert.match(set, /Secure/);
  const cookie = set.split(';')[0]!;
  await open(app, '/new', cookie, { siteUrl: 'example.com', businessType: 'plumber', city: 'Leeds', permission: 'yes' });
  await open(app, '/clients/example-com/scan', cookie, {});
  await open(app, '/clients/example-com/scan', cookie, {});
  assert.deepEqual(started, ['scan example-com'], 'a second click does not start a second scan');
  assert.match(await (await open(app, '/clients/example-com', cookie)).text(), /data-job/);
  assert.match(await (await open(app, '/clients/example-com/fixes', cookie)).text(), /Not available on this copy/);
  assert.doesNotMatch(await (await open(app, '/settings', cookie)).text(), /name="GEMINI_API_KEY"/);
  const auth = new Auth(store);
  assert.notEqual(await auth.jobPass('scan example-com'), await auth.jobPass('scan other-com'));
});

test('the data folder cannot be left', async () => {
  const store = new FileStore(path.join(tmpdir(), 'seology-none'));
  await assert.rejects(store.get('../secret'), /not allowed/);
});
