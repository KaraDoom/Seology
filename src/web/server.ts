import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { listClients } from '../client.ts';
import { APP_NAME, dataDir, projectDir } from '../config.ts';
import type { GitHubOptions } from '../fixes/engine.ts';
import { failJob, JOB_KINDS, readJob, runReport, runScan } from '../job.ts';
import { askGemini, type Ask } from '../report/ai.ts';
import type { ScanOptions } from '../scan.ts';
import { scanDue } from '../schedule.ts';
import { FileStore } from '../store.ts';
import { createApp } from './app.ts';
import { nodeHandler } from './node.ts';

export interface ServerOptions {
  dataDir: string;
  envFile: string;
  host?: string;
  port?: number;
  /** Set when a web server such as Caddy sits in front and handles HTTPS. */
  trustProxy?: boolean;
  setupCode?: string;
  scan?: ScanOptions;
  ask?: Ask;
  github?: GitHubOptions;
  outside?: typeof fetch;
}

/** How often to look for scheduled scans that are due. */
const LOOK_MS = 15 * 60_000;

/** Saves keys in the .env file, keeping its other lines. */
export async function saveKeys(file: string, keys: Record<string, string>): Promise<void> {
  const rows = existsSync(file) ? (await readFile(file, 'utf8')).split(/\r?\n/) : [];
  for (const [name, value] of Object.entries(keys)) {
    const at = rows.findIndex((r) => r.startsWith(`${name}=`));
    if (at >= 0) rows[at] = `${name}=${value}`;
    else rows.push(`${name}=${value}`);
    process.env[name] = value;
  }
  await writeFile(file, `${rows.join('\n').trimEnd()}\n`, { mode: 0o600 });
  await chmod(file, 0o600);
}

/** Runs the web app on a PC or VPS. */
export async function startServer(options: ServerOptions): Promise<{ server: Server; url: string; setupCode: string }> {
  const store = new FileStore(options.dataDir);
  const setupCode = options.setupCode || randomBytes(6).toString('hex');
  // Work that was running when the program stopped will not come back.
  for (const id of await listClients(store)) {
    for (const kind of JOB_KINDS) if ((await readJob(store, id, kind))?.status === 'running') await failJob(store, id, kind, `${APP_NAME} was closed before this finished. Start it again.`);
  }
  const app = createApp({
    store, setupCode,
    start: async (kind, id) => void (kind === 'scan' ? runScan(store, id, options.scan) : runReport(store, id, options.ask ?? askGemini)),
    saveKeys: (keys) => saveKeys(options.envFile, keys),
    workDir: path.join(options.dataDir, 'repos'),
    ...(options.github && { github: options.github }), ...(options.outside && { outside: options.outside }),
  });

  const answer = nodeHandler(app, options.trustProxy ?? false);
  const server = createServer((req, res) => void answer(req, res));
  const host = options.host || '127.0.0.1';
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 4000, host, resolve);
  });
  let looking = false;
  const look = async () => {
    if (looking) return;
    looking = true;
    await scanDue(store, (id) => runScan(store, id, options.scan)).catch((err: unknown) => console.error(err));
    looking = false;
  };
  const timers = [setTimeout(look, 60_000), setInterval(look, LOOK_MS)];
  for (const t of timers) t.unref();
  server.once('close', () => timers.forEach((t) => clearInterval(t)));
  return { server, url: `http://${host === '127.0.0.1' ? 'localhost' : host}:${(server.address() as AddressInfo).port}`, setupCode };
}

if (import.meta.main) {
  const envFile = path.join(projectDir(), '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { HOST, PORT, TRUST_PROXY, SETUP_CODE } = process.env;
  try {
    const dir = dataDir();
    const { url, setupCode } = await startServer({ dataDir: dir, envFile, host: HOST || '127.0.0.1', port: Number(PORT) || 4000, trustProxy: TRUST_PROXY === '1', setupCode: SETUP_CODE ?? '' });
    console.log(`${APP_NAME} is running. Open ${url} in your browser.`);
    if (!(await new FileStore(dir).get('owner.json'))) console.log(`Setup code for your first visit: ${setupCode}`);
    console.log(`Client data is saved in ${dir}\nLeave this window open. Press Ctrl+C to stop.`);
  } catch (err) {
    const busy = (err as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(busy ? `Port ${PORT || 4000} is in use. Is ${APP_NAME} already running? Otherwise set PORT in .env to another number.` : err);
    process.exitCode = 1;
  }
}
