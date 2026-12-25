import { importData } from './data/import.ts';
import { importsPrefix, listScans, loadClient, loadScan, saveReport, saveScan, stamp } from './client.ts';
import { rewrite, type Ask } from './report/ai.ts';
import { buildReport } from './report/report.ts';
import { scan, type ScanOptions } from './scan.ts';
import { getJson, putJson, type Store } from './store.ts';

export const JOB_KINDS = ['scan', 'report', 'fix'] as const;
export type JobKind = (typeof JOB_KINDS)[number];

/** Work in progress. Kept in the store, so the page showing it can be closed and opened again. */
export interface Job {
  status: 'running' | 'done' | 'failed';
  startedAt: string;
  updatedAt: string;
  lines: string[];
  error: string | null;
}

/** With no sign of life for this long, the work is taken to have been cut off. */
const SILENCE_MS = 2 * 60_000;
const HEARTBEAT_MS = 20_000;

const key = (id: string, kind: JobKind) => importsPrefix(id).replace(/imports\/$/, `jobs/${kind}.json`);
const now = () => new Date().toISOString();

export async function readJob(store: Store, id: string, kind: JobKind): Promise<Job | null> {
  const job = await getJson<Job>(store, key(id, kind));
  if (job?.status === 'running' && Date.now() - Date.parse(job.updatedAt) > SILENCE_MS) {
    return { ...job, status: 'failed', error: 'The work was cut off before it finished. Start it again.' };
  }
  return job;
}

/** Marks the work as running. False when the same kind of work is already under way for this client. */
export async function claimJob(store: Store, id: string, kind: JobKind): Promise<boolean> {
  if ((await readJob(store, id, kind))?.status === 'running') return false;
  await putJson(store, key(id, kind), { status: 'running', startedAt: now(), updatedAt: now(), lines: ['Starting'], error: null } satisfies Job);
  return true;
}

export async function failJob(store: Store, id: string, kind: JobKind, error: string): Promise<void> {
  const job = await getJson<Job>(store, key(id, kind));
  await putJson(store, key(id, kind), { status: 'failed', startedAt: job?.startedAt ?? now(), updatedAt: now(), lines: job?.lines ?? [], error } satisfies Job);
}

/** Runs the work and keeps its progress. Never throws: what went wrong is kept with the job. */
export async function runJob(store: Store, id: string, kind: JobKind, work: (log: (line: string) => void) => Promise<void>): Promise<void> {
  const job: Job = { status: 'running', startedAt: now(), updatedAt: now(), lines: [], error: null };
  let saving: Promise<void> = Promise.resolve();
  // One write at a time, always of the latest state.
  const save = () => (saving = saving.then(() => putJson(store, key(id, kind), { ...job, updatedAt: now() })).catch(() => {}));
  const heartbeat = setInterval(save, HEARTBEAT_MS);
  let error: string | null = null;
  try {
    await work((line) => {
      job.lines.push(line.trim());
      // Where writes are limited, the heartbeat alone saves the progress.
      if (!store.metered) void save();
    });
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  clearInterval(heartbeat);
  await saving;
  // A client deleted while the work ran must not come back.
  if (await loadClient(store, id)) await putJson(store, key(id, kind), { ...job, status: error === null ? 'done' : 'failed', updatedAt: now(), error });
}

export const runScan = (store: Store, id: string, options: ScanOptions = {}) =>
  runJob(store, id, 'scan', async (log) => {
    const input = await loadClient(store, id);
    if (!input) throw new Error('This client no longer exists.');
    const result = await scan(input, { ...options, log });
    if (await loadClient(store, id)) await saveScan(store, id, result.scan);
  });

/** Makes a draft report from the latest scan, with the AI's wording when "ask" is given. Returns its name. */
export async function makeReport(store: Store, id: string, ask: Ask | null): Promise<string> {
  const [latest] = await listScans(store, id);
  const found = latest ? await loadScan(store, id, latest) : null;
  const input = await loadClient(store, id);
  if (!found || !input) throw new Error('Scan the site first.');
  // Searches, private words and rankings may have been edited since the scan.
  const own = buildReport({ ...found, input }, await importData(store, importsPrefix(id), found.coverage.site));
  const report = ask ? await rewrite(own, ask) : own;
  const name = stamp(new Date().toISOString());
  await saveReport(store, id, name, report);
  return name;
}

export const runReport = (store: Store, id: string, ask: Ask) =>
  runJob(store, id, 'report', async (log) => {
    log('Waiting for Gemini, usually under a minute');
    await makeReport(store, id, ask);
  });
