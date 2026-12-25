import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { crawl } from '../src/crawl/crawler.ts';
import { runJob } from '../src/job.ts';
import { scan } from '../src/scan.ts';
import { checkSpeed } from '../src/speed.ts';
import vercel, { blobStore, listOnce } from '../src/web/vercel.ts';
import { fakeBlobs } from './fake-blobs.ts';
import { clientInput, FAULTY, HEALTHY, serve, type FakeSite } from './fake-site.ts';
import { MemoryStore } from './memory-store.ts';

const names = ['BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID', 'SETUP_CODE', 'CRON_SECRET', 'VERCEL_PROJECT_PRODUCTION_URL'];
const old = names.map((n) => process.env[n]);
let blobs: ReturnType<typeof fakeBlobs>;
let server: Server;
let site: FakeSite;
let base: string;

before(async () => {
  for (const n of names) delete process.env[n];
  blobs = fakeBlobs();
  site = await serve(HEALTHY);
  server = createServer((req, res) => void vercel(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  blobs.restore();
  server.close();
  server.closeAllConnections();
  await site.close();
  names.forEach((n, i) => (old[i] === undefined ? delete process.env[n] : (process.env[n] = old[i])));
});

let cookie = '';
async function open(at: string, form?: Record<string, string>) {
  // Vercel handles HTTPS and says so in these headers.
  const res = await fetch(base + at, {
    method: form ? 'POST' : 'GET', redirect: 'manual', ...(form && { body: new URLSearchParams(form) }),
    headers: { cookie, 'x-forwarded-proto': 'https', 'x-forwarded-for': '10.0.0.1', ...(form && { origin: base.replace('http:', 'https:') }) },
  });
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
  return { status: res.status, to: res.headers.get('location'), html: await res.text() };
}

test('Vercel: says which storage to connect, then sets up, scans and shows the result', async () => {
  const missing = await open('/');
  assert.equal(missing.status, 503);
  assert.match(missing.html, /Private access/);

  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_secret';
  assert.equal((await open('/wp-admin')).to, '/login');
  assert.equal(blobs.count.reads, 0, 'strangers trying addresses do not use up the limits');
  assert.equal((await open('/setup')).status, 503, 'needs SETUP_CODE');
  process.env.SETUP_CODE = 'the code';
  assert.equal((await open('/setup', { code: 'the code', password: 'correct horse battery' })).to, '/');

  assert.match((await open('/new', { siteUrl: site.origin, businessType: 'plumber', city: 'Leeds', permission: 'yes' })).to!, /^\/clients\/localhost/);
  const at = `/clients/localhost-${new URL(site.origin).port}`;
  blobs.count.writes = 0;
  assert.equal((await open(`${at}/scan`, {})).to, at);
  assert.match((await open(at)).html, /data-wait="10000"/);
  for (;;) {
    const reads: number = blobs.count.reads;
    const job = JSON.parse((await open(`${at}/jobs/scan`)).html) as { status: string };
    assert.equal(blobs.count.reads - reads, 2, 'asking for progress is cheap');
    if (job.status !== 'running') {
      assert.equal(job.status, 'done');
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(blobs.count.writes <= 5, `${blobs.count.writes} writes for one scan`);

  blobs.count.lists = 0;
  assert.match((await open(at)).html, /Scan again/);
  assert.ok(blobs.count.lists <= 4);
  assert.equal((await open('/')).status, 200);
});

test('Vercel: the daily call scans what is due, and nobody else can make it', async () => {
  const id = `localhost-${new URL(site.origin).port}`;
  const daily = (secret: string, at = '/cron') => fetch(base + at, { headers: { authorization: `Bearer ${secret}` } });
  assert.equal((await daily('undefined')).status, 401, 'off while there is no secret');
  assert.match((await open(`/clients/${id}/details`)).html, /Needs CRON_SECRET/);
  process.env.CRON_SECRET = 'a long secret';
  assert.equal((await daily('a guess')).status, 401);
  assert.equal((await daily('a guess', `/cron?id=${id}`)).status, 401);

  await open(`/clients/${id}/details`, { businessType: 'plumber', city: 'Leeds', permission: 'yes', scanEvery: 'week' });
  assert.equal(await (await daily('a long secret')).text(), '0 started, 0 failed', 'it was scanned today');
  for (const name of [...blobs.files.keys()].filter((k) => k.startsWith(`clients/${id}/scans/`))) blobs.files.delete(name);
  blobs.count.writes = 0;
  assert.equal(await (await daily('a long secret')).text(), '1 started, 0 failed');
  assert.equal(await (await daily('a long secret', `/cron?id=${id}`)).text(), 'Nothing to do', 'a second call does not scan twice');
  while (!/"status":"done"/.test((await open(`/clients/${id}/jobs/scan`)).html)) await new Promise((r) => setTimeout(r, 100));
  assert.ok(blobs.count.writes <= 5, `${blobs.count.writes} writes for one scan`);
  assert.ok([...blobs.files.keys()].some((k) => k.startsWith(`clients/${id}/scans/`)));
});

test('Vercel Blob: keeps, replaces, lists and deletes files', async () => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_secret';
  for (const n of ['5', '1', '4', '2', '3']) await blobStore.put(`t/${n} é.csv`, n);
  await blobStore.put('t/1 é.csv', 'again');
  assert.equal((await blobStore.get('t/1 é.csv'))!.toString(), 'again');
  assert.equal(await blobStore.get('t/none'), null);
  assert.deepEqual(await blobStore.list('t/'), ['1', '2', '3', '4', '5'].map((n) => `t/${n} é.csv`));
  await blobStore.delete('t/1 é.csv');
  assert.equal((await blobStore.list('t/')).length, 4);
});

test('one list answers the narrower ones, until something changes', async () => {
  const store = new MemoryStore();
  let lists = 0;
  const once = listOnce({ get: store.get, put: store.put, delete: store.delete, list: (p) => (lists++, store.list(p)) });
  await store.put('clients/a/client.json', '1');
  await store.put('clients/ab/scans/1/scan.json', '1');
  assert.equal((await once.list('clients/')).length, 2);
  assert.deepEqual(await once.list('clients/a/'), ['clients/a/client.json']);
  assert.deepEqual(await once.list('clients/ab/scans/'), ['clients/ab/scans/1/scan.json']);
  assert.equal(lists, 1);
  await once.put('clients/a/new', '1');
  assert.deepEqual(await once.list('clients/a/n'), ['clients/a/new']);
  assert.equal(lists, 2);
});

test('progress is not written line by line where writes are limited', async () => {
  const store = Object.assign(new MemoryStore(), { metered: true });
  let writes = 0;
  const { put } = store;
  store.put = (k, v) => (writes++, put(k, v));
  await put('clients/a/client.json', '{}');
  await runJob(store, 'a', 'scan', async (log) => { for (let i = 0; i < 50; i++) log(`${i}`); });
  assert.equal(writes, 1);
});

test('a scan with a time limit ends in time and says what was left out', async () => {
  const limits = { maxPages: 100, delayMs: 100, timeoutMs: 2000, maxBytes: 200_000 };
  const faulty = await serve(FAULTY);
  const started = Date.now();
  const { scan: result } = await scan(clientInput(faulty.origin, { competitors: [site.origin] }), { client: limits, competitor: limits, timeMs: 1000 });
  await faulty.close();
  assert.ok(Date.now() - started < 1500, `${Date.now() - started} ms`);
  assert.match(result.coverage.stoppedEarly!, /time for one scan/);
  assert.ok(result.coverage.knownPagesNotVisited.length > 0);
  assert.match(result.findings.filter((f) => f.check === 'coverage').map((f) => f.evidence).join(), /time for one scan/);

  const [speed] = await checkSpeed(['https://example.com/'], 'https://example.com/', undefined, Date.now());
  assert.equal(speed!.status, 'not_checked');
  assert.match(speed!.evidence, /time for one scan/);
});

test('a site that never answers cannot hold a scan past its time', async () => {
  const slow = createServer(() => {});
  await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve));
  const result = await crawl(`http://localhost:${(slow.address() as AddressInfo).port}`, { limits: { maxPages: 5, delayMs: 1, timeoutMs: 20_000, maxBytes: 1000, stopAt: Date.now() - 14_700 } });
  slow.close();
  slow.closeAllConnections();
  assert.equal(result.pages.length, 0);
  assert.ok(result.stopped);
});
