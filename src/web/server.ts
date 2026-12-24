import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { listClients } from '../client.ts';
import { APP_NAME, dataDir, projectDir } from '../config.ts';
import type { GitHubOptions } from '../fixes/engine.ts';
import { failJob, JOB_KINDS, readJob, runReport, runScan } from '../job.ts';
import { askGemini, type Ask } from '../report/ai.ts';
import type { ScanOptions } from '../scan.ts';
import { FileStore } from '../store.ts';
import { createApp } from './app.ts';

const MAX_BODY = 21_000_000;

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
}

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BODY) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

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
    ...(options.github && { github: options.github }),
  });

  const server = createServer((req, res) => {
    void (async () => {
      const header = (name: string) => (options.trustProxy ? String(req.headers[name] ?? '').split(',').at(-1)!.trim() : '');
      const protocol = header('x-forwarded-proto') === 'https' ? 'https' : 'http';
      const base = `${protocol}://${req.headers.host ?? 'localhost'}`;
      if (!URL.canParse(req.url ?? '/', base) || !req.url?.startsWith('/')) return void res.writeHead(400).end();
      const body = req.method === 'POST' ? await readBody(req) : undefined;
      if (body === null) return void res.writeHead(413, { connection: 'close' }).end('Upload up to 20 MB at once.');
      const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(', ') : v] as [string, string]])));
      const answer = await app(new Request(base + req.url, { method: req.method ?? 'GET', headers, ...(body && { body: new Uint8Array(body) }) }), header('x-forwarded-for') || req.socket.remoteAddress || 'unknown');
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await answer.arrayBuffer()));
    })().catch((err: unknown) => {
      console.error(err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  const host = options.host || '127.0.0.1';
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 4000, host, resolve);
  });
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
