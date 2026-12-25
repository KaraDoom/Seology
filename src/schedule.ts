import { claimJob, readJob } from './job.ts';
import { listClients, listScans, loadClient } from './client.ts';
import type { Store } from './store.ts';
import type { ClientInput } from './types.ts';

const DAY_MS = 24 * 60 * 60_000;
export const EVERY = { week: { days: 7, word: 'Every week' }, month: { days: 30, word: 'Every month' } } as const;
export type Every = keyof typeof EVERY;
export const isEvery = (text: unknown): text is Every => typeof text === 'string' && Object.hasOwn(EVERY, text);

/** Hosting may look only once a day and not at the same minute, so a scan may start this much early. */
const EARLY_MS = DAY_MS / 2;

const scanTime = (stamp: string) => Date.parse(`${stamp.slice(0, 10)}T${stamp.slice(11).replaceAll('-', ':')}Z`);

/** When the next scheduled scan is due. null when the client has no schedule. A scan that failed is tried again a day later. */
export function nextScan(input: ClientInput, latest: string | undefined, job: { status: string; startedAt: string } | null): number | null {
  if (!input.scanEvery) return null;
  const done = latest ? scanTime(latest) + EVERY[input.scanEvery].days * DAY_MS : 0;
  return job?.status === 'failed' ? Math.max(done, Date.parse(job.startedAt) + DAY_MS) : done;
}

/** Clients whose scan is due, the longest overdue first. */
export async function dueClients(store: Store, now = Date.now()): Promise<string[]> {
  const all = await Promise.all((await listClients(store)).map(async (id) => {
    const input = await loadClient(store, id);
    if (!input?.scanEvery || !input.permissionConfirmed) return [];
    const [scans, job] = await Promise.all([listScans(store, id), readJob(store, id, 'scan')]);
    const at = nextScan(input, scans[0], job);
    return at !== null && job?.status !== 'running' && at - EARLY_MS <= now ? [{ id, at }] : [];
  }));
  return all.flat().sort((a, b) => a.at - b.at).map((c) => c.id);
}

/** Scans every due client, one after another. */
export async function scanDue(store: Store, scan: (id: string) => Promise<void>): Promise<void> {
  for (const id of await dueClients(store)) if (await claimJob(store, id, 'scan')) await scan(id);
}
