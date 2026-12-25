import { del, get, list, put } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import { runReport, runScan } from '../job.ts';
import { askGemini } from '../report/ai.ts';
import type { Store } from '../store.ts';
import { createApp, type App } from './app.ts';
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

export const vercelApp: App = async (req, address) => {
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
    const words = 'In Vercel, open Storage, create a Blob store with Private access and connect it to this project. Then redeploy.';
    return new Response(layout('Storage is missing', message('Storage is missing', words), false), { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  return createApp({
    store: listOnce(blobStore),
    setupCode: process.env.SETUP_CODE || null,
    // The work goes on after the page is sent, inside the same 300 seconds.
    start: async (kind, id) => waitUntil(kind === 'scan' ? runScan(blobStore, id, { timeMs: SCAN_MS }) : runReport(blobStore, id, askGemini)),
    saveKeys: null,
    workDir: null,
  })(req, address);
};

export default nodeHandler(vercelApp, true);
