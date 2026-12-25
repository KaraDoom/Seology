import type { IncomingMessage, ServerResponse } from 'node:http';
import type { App } from './app.ts';

const MAX_BODY = 21_000_000;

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

/** Lets the app answer Node's own requests. "trustProxy" is for a web server in front that handles HTTPS. */
export function nodeHandler(app: App, trustProxy: boolean): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    try {
      const header = (name: string) => (trustProxy ? String(req.headers[name] ?? '').split(',').at(-1)!.trim() : '');
      const protocol = header('x-forwarded-proto') === 'https' ? 'https' : 'http';
      const base = `${protocol}://${req.headers.host ?? 'localhost'}`;
      if (!URL.canParse(req.url ?? '/', base) || !req.url?.startsWith('/')) return void res.writeHead(400).end();
      const body = req.method === 'POST' ? await readBody(req) : undefined;
      if (body === null) return void res.writeHead(413, { connection: 'close' }).end('Upload up to 20 MB at once.');
      const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(', ') : v] as [string, string]])));
      const answer = await app(new Request(base + req.url, { method: req.method ?? 'GET', headers, ...(body && { body: new Uint8Array(body) }) }), header('x-forwarded-for') || req.socket.remoteAddress || 'unknown');
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await answer.arrayBuffer()));
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  };
}
