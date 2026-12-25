import { del, get, list, put } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import { isClientId } from '../client.ts';
import { claimJob, runReport, runScan } from '../job.ts';
import { askGemini } from '../report/ai.ts';
import { dueClients } from '../schedule.ts';
import type { Store } from '../store.ts';
import { createApp, type App, type SiteMemory } from './app.ts';
import { same } from './auth.ts';
import { nodeHandler } from './node.ts';
import { layout, message } from './views.ts';

/** Vercel ends a function after 300 seconds. The scan plans to be done before that, with room to save the result. */
const SCAN_MS = 255_000;

/** Keeps client data in the project's private Vercel Blob store. */
export const blobStore: Store = {
  metered: true,
  get: async (key) => {
    // Without the cache, because it can be a minute behind.
    const found = await get(key, { access: 'private', useCache: false });
    return found?.stream ? Buffer.from(await new Response(found.stream).arrayBuffer()) : null;
  },
  put: async (key, value) => void (await put(key, value, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/octet-stream' })),
  list: async (prefix) => {
    const keys: string[] = [];
    let cursor: string | undefined;
    do {
      const part = await list({ prefix, limit: 1000, ...(cursor && { cursor }) });
      keys.push(...part.blobs.map((b) => b.pathname));
      cursor = part.hasMore ? part.cursor : undefined;
    } while (cursor);
    return keys.sort();
  },
  delete: (key) => del(key),
};

/** For one request: a list that was read once also answers the narrower ones. Lists are what the free plan has fewest of. */
export function listOnce(store: Store): Store {
  const lists = new Map<string, Promise<string[]>>();
  return {
    ...store,
    put: (key, value) => (lists.clear(), store.put(key, value)),
    delete: (key) => (lists.clear(), store.delete(key)),
    list: async (prefix) => {
      const wide = /^clients\/[^/]+\//.exec(prefix)?.[0] ?? prefix;
      const known = [...lists.keys()].find((k) => wide.startsWith(k)) ?? wide;
      if (!lists.has(known)) lists.set(known, store.list(known));
      return (await lists.get(known)!).filter((k) => k.startsWith(prefix));
    },
  };
}

/** Stays while one copy of the function lives. */
const memory: SiteMemory = { site: null, until: 0 };
/** More at once than this would use up the free storage limits within days. */
const MOST_AT_ONCE = 10;

/**
 * Vercel calls this once a day. Each due scan then gets a request of its own, because one request
 * has only 300 seconds.
 */
async function cron(req: Request, url: URL): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || !same(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) return new Response('Not allowed', { status: 401 });
  const store = listOnce(blobStore);
  const id = url.searchParams.get('id');
  if (id) {
    if (!isClientId(id) || !(await dueClients(store)).includes(id) || !(await claimJob(store, id, 'scan'))) return new Response('Nothing to do');
    waitUntil(runScan(blobStore, id, { timeMs: SCAN_MS }));
    return new Response('Started');
  }
  const due = (await dueClients(store)).slice(0, MOST_AT_ONCE);
  // The daily call can come in on an address that needs a Vercel login. The main address does not.
  const base = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : url.origin;
  const started = await Promise.all(due.map((one) => fetch(`${base}/cron?id=${one}`, { headers: { authorization: `Bearer ${secret}` }, redirect: 'manual' }).then((r) => r.ok, () => false)));
  const failed = started.filter((ok) => !ok).length;
  return new Response(`${due.length - failed} started, ${failed} failed`, { status: failed ? 500 : 200 });
}

export const vercelApp: App = async (req, address) => {
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
    const words = 'In Vercel, open Storage, create a Blob store with Private access and connect it to this project. Then redeploy.';
    return new Response(layout('Storage is missing', message('Storage is missing', words), null), { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  const url = new URL(req.url);
  if (url.pathname === '/cron') return cron(req, url);
  return createApp({
    store: listOnce(blobStore), memory,
    ...(!process.env.CRON_SECRET && { scheduleNeeds: 'Needs CRON_SECRET in the hosting settings first: a long random text of letters and digits. Then redeploy.' }),
    setupCode: process.env.SETUP_CODE || null,
    // The work goes on after the page is sent, inside the same 300 seconds.
    start: async (kind, id) => waitUntil(kind === 'scan' ? runScan(blobStore, id, { timeMs: SCAN_MS }) : runReport(blobStore, id, askGemini)),
    saveKeys: null,
    workDir: null,
  })(req, address);
};

export default nodeHandler(vercelApp, true);
