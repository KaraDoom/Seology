// Starts the web app with made-up clients and a throwaway data folder, so you can try it without a real site.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { importsPrefix, clientId, saveClient } from '../src/client.ts';
import { APP_NAME } from '../src/config.ts';
import { makeReport, runScan } from '../src/job.ts';
import { FileStore } from '../src/store.ts';
import { Auth } from '../src/web/auth.ts';
import { startServer } from '../src/web/server.ts';
import { EXPORTS } from './fake-data.ts';
import { clientInput, FAULTY, HEALTHY, RIVAL, serve } from './fake-site.ts';

const PASSWORD = 'demo password 1234';
const dir = await mkdtemp(path.join(tmpdir(), 'seology-demo-'));
const store = new FileStore(dir);
const [faulty, healthy, rival] = await Promise.all([serve(FAULTY), serve(HEALTHY), serve(RIVAL)]);

const limits = { maxPages: 100, delayMs: 20, timeoutMs: 5000, maxBytes: 1_000_000 };
const clients = [
  clientInput(faulty.origin, { targetSearches: ['emergency plumber leeds', 'boiler repair'], competitors: [rival.origin], observedRankings: [{ search: 'boiler repair leeds', position: 14, date: '2026-01-05' }] }),
  clientInput(healthy.origin, { targetSearches: ['plumber leeds'] }),
];
await new Auth(store).setPassword(PASSWORD);
for (const input of clients) {
  const id = clientId(input.siteUrl);
  await saveClient(store, id, input);
  await runScan(store, id, { client: limits, competitor: limits });
}
const id = clientId(faulty.origin);
for (const [name, body] of Object.entries(EXPORTS)) await store.put(importsPrefix(id) + path.basename(name), body.replaceAll('https://example.com', faulty.origin));
await makeReport(store, id, null);

const { url } = await startServer({ dataDir: dir, envFile: path.join(dir, '.env'), port: Number(process.env.PORT) || 4000 });
console.log(`${APP_NAME} demo with made-up clients: ${url}\nPassword: ${PASSWORD}\nPress Ctrl+C to stop. Everything in the demo is then deleted.`);
process.once('SIGINT', () => void rm(dir, { recursive: true, force: true }).then(() => process.exit(0)));
