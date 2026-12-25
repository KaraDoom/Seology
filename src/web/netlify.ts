import { getStore } from '@netlify/blobs';
import { CLIENT_LIMITS } from '../config.ts';
import { isClientId } from '../client.ts';
import { claimJob, failJob, runReport, runScan } from '../job.ts';
import { askGemini } from '../report/ai.ts';
import { dueClients } from '../schedule.ts';
import type { Store } from '../store.ts';
import { createApp, type App, type SiteMemory } from './app.ts';
import { Auth, same } from './auth.ts';

/** Netlify stops background work after 15 minutes, so fewer pages are read than on a PC or VPS. */
const PAGES = 50;
const WORK_PATH = '/background/work';

/** Keeps client data in the site's private Netlify Blobs. */
function blobStore(): Store {
  const blobs = getStore({ name: 'seology', consistency: 'strong' });
  return {
    get: async (key) => {
      const value = await blobs.get(key, { type: 'arrayBuffer' });
      return value && Buffer.from(value);
    },
    put: async (key, value) => void (await blobs.set(key, typeof value === 'string' ? value : new Blob([new Uint8Array(value)]))),
    list: async (prefix) => (await blobs.list({ prefix })).blobs.map((b) => b.key).sort(),
    delete: (key) => blobs.delete(key),
  };
}

const memory: SiteMemory = { site: null, until: 0 };

async function startWork(store: Store, kind: 'scan' | 'report', id: string, origin: string): Promise<void> {
  const res = await fetch(origin + WORK_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id, pass: await new Auth(store).jobPass(`${kind} ${id}`) }) });
  if (!res.ok) throw new Error(`The background work could not be started (HTTP ${res.status}).`);
}

/** Netlify runs this once a day. It has 30 seconds, so it only starts the scans that are due. */
export async function netlifySchedule(): Promise<void> {
  const store = blobStore();
  const origin = process.env.URL;
  if (!origin) throw new Error('Netlify gave no address for this site.');
  for (const id of await dueClients(store)) {
    if (await claimJob(store, id, 'scan')) await startWork(store, 'scan', id, origin).catch((err: unknown) => failJob(store, id, 'scan', String(err)));
  }
}

export const netlifyApp: App = (req, address) => {
  const store = blobStore();
  return createApp({
    store,
    setupCode: process.env.SETUP_CODE || null,
    memory,
    start: (kind, id, origin) => startWork(store, kind, id, origin),
    saveKeys: null,
    workDir: null,
  })(req, address);
};

/** Does the slow work that the app asked for. Only the app knows the pass. */
export async function netlifyWork(req: Request): Promise<void> {
  const { kind, id, pass } = (await req.json().catch(() => ({}))) as { kind?: unknown; id?: unknown; pass?: unknown };
  if (typeof id !== 'string' || !isClientId(id) || typeof pass !== 'string' || (kind !== 'scan' && kind !== 'report')) return;
  const store = blobStore();
  const want = await new Auth(store).jobPass(`${kind} ${id}`);
  if (!want || !same(pass, want)) return;
  if (kind === 'scan') await runScan(store, id, { client: { ...CLIENT_LIMITS, maxPages: PAGES } });
  else await runReport(store, id, askGemini);
}
