import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ClientInput } from '../src/types.ts';

type Reply = string | { status?: number; headers?: Record<string, string>; body?: string };
export type Routes = Record<string, Reply | ((req: IncomingMessage) => Reply)>;

export interface FakeSite {
  origin: string;
  /** Every request received, in order. */
  log: { path: string; at: number; agent: string }[];
  close(): Promise<void>;
}

/** Serves made-up pages on this computer. "ORIGIN" in a page becomes the site's own address. */
export async function serve(routes: Routes): Promise<FakeSite> {
  const log: FakeSite['log'] = [];
  let origin = '';
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const path = req.url ?? '/';
    log.push({ path, at: Date.now(), agent: req.headers['user-agent'] ?? '' });
    const route = routes[path];
    const reply = typeof route === 'function' ? route(req) : route;
    const { status = 200, headers = {}, body = '' } = typeof reply === 'string' ? { body: reply } : (reply ?? { status: 404, body: '<h1>Not found</h1>' });
    const type = path.endsWith('.xml') ? 'application/xml' : path.endsWith('.txt') ? 'text/plain' : 'text/html; charset=utf-8';
    const fill = (s: string) => s.replaceAll('ORIGIN', origin);
    res.writeHead(status, { 'content-type': type, ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, fill(v)])) });
    res.end(req.method === 'HEAD' ? undefined : fill(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  return {
    origin,
    log,
    close: () => new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}

/** Different filler per topic, so pages only look alike when they are meant to. */
export function filler(topic: string, sentences = 25): string {
  return Array.from({ length: sentences }, (_, i) => `Point ${i} about ${topic} explains ${topic} step ${i * 7} in detail.`).join(' ');
}

const NAV = '<nav><a href="/">Home</a> <a href="/boiler-repair">Boiler repair</a> <a href="/drains">Drains</a> <a href="/contact">Contact</a></nav>';

export function html(o: { title?: string; desc?: string; head?: string; h1?: string; body?: string; nav?: string }): string {
  return `<!doctype html><html lang="en"><head>${o.title === undefined ? '' : `<title>${o.title}</title>`}${
    o.desc ? `<meta name="description" content="${o.desc}">` : ''}${o.head ?? ''}</head><body><header>${o.nav ?? NAV}</header><main>${
    o.h1 ? `<h1>${o.h1}</h1>` : ''}${o.body ?? ''}</main></body></html>`;
}

const canonical = (path: string) => `<link rel="canonical" href="ORIGIN${path}">`;

/** A made-up plumber with one of each fault. */
export const FAULTY: Routes = {
  '/robots.txt': 'User-agent: *\nDisallow: /private\nSitemap: ORIGIN/sitemap.xml\n',
  '/sitemap.xml': `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${['/', '/boiler-repair', '/hidden', '/lonely', '/gone', '/private/offer', '/old-page'].map((p) => `<url><loc>ORIGIN${p}</loc></url>`).join('')}</urlset>`,
  '/': html({
    title: 'Home', head: canonical('/'), h1: 'Welcome',
    body: `<p>${filler('plumbing')}</p><a href="/hidden">Offers</a> <a href="/twin-a">A</a> <a href="/twin-b">B</a> <a href="/old-page">Old</a>
      <a href="/loop-a">Loop</a> <a href="/broken">Broken</a> <a href="/crash">Crash</a> <a href="/app">App</a> <a href="/points-home">Points home</a>
      <a href="/price-list.pdf">Prices</a> <a href="/logout">Log out</a> <a href="/private/area">Private</a>
      <img src="/van.jpg"><img src="/line.png" alt="">
      <script type="application/ld+json">{"@type":"Plumber","name":"Test Plumbing","telephone":"0113 496 0999"}</script>
      <script type="application/ld+json">{ broken }</script>`,
  }),
  '/boiler-repair': html({ title: 'Boiler repair', desc: 'Boilers repaired.', head: canonical('/boiler-repair'), h1: 'Boiler repair', body: `<p>${filler('boilers')}</p>` }),
  '/drains': html({ desc: 'Drains cleared.', head: canonical('/drains'), body: `<h2>Drain clearing</h2><p>Short text.</p>` }),
  '/contact': html({ title: 'Contact', desc: 'Contact us.', head: canonical('/contact'), h1: 'Contact', body: '<p>Call <a href="tel:+441134960100">0113 496 0100</a>.</p>' }),
  '/hidden': html({ title: 'Offers', desc: 'Offers.', head: `<meta name="robots" content="noindex, follow">${canonical('/hidden')}`, h1: 'Offers', body: `<p>${filler('offers')}</p>` }),
  '/lonely': html({ title: 'Lonely', desc: 'Lonely.', head: canonical('/lonely'), h1: 'Lonely', body: `<p>${filler('loneliness')}</p>` }),
  '/twin-a': html({ title: 'Twin', desc: 'Twin.', head: canonical('/twin-a'), h1: 'Twin A', body: `<p>${filler('twins')}</p>` }),
  '/twin-b': html({ title: 'Twin', desc: 'Twin.', head: canonical('/twin-b'), h1: 'Twin B', body: `<p>${filler('twins')}</p>` }),
  '/points-home': html({ title: 'Points home', desc: 'Points home.', head: canonical('/'), h1: 'Points home', body: `<p>${filler('pointing')}</p>` }),
  '/old-page': { status: 302, headers: { location: '/older-page' } },
  '/older-page': { status: 301, headers: { location: '/boiler-repair' } },
  '/loop-a': { status: 301, headers: { location: '/loop-b' } },
  '/loop-b': { status: 301, headers: { location: '/loop-a' } },
  '/crash': { status: 500, body: 'error' },
  '/app': '<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
  '/price-list.pdf': { headers: { 'content-type': 'application/pdf' } },
};

/** A made-up plumber with nothing wrong. */
export const HEALTHY: Routes = {
  '/robots.txt': 'User-agent: *\nAllow: /\nSitemap: ORIGIN/sitemap.xml\n',
  '/sitemap.xml': `<urlset>${['/', '/boiler-repair', '/drains', '/contact'].map((p) => `<url><loc>ORIGIN${p}</loc></url>`).join('')}</urlset>`,
  '/': html({
    title: 'Plumber in Leeds | Test Plumbing', desc: 'A plumber in Leeds.', head: canonical('/'), h1: 'Plumber in Leeds',
    body: `<p>${filler('plumbing')}</p><img src="/van.jpg" alt="Our van">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Plumber","name":"Test Plumbing","telephone":"+44 113 496 0100","address":{"@type":"PostalAddress","addressLocality":"Leeds"}}]}</script>`,
  }),
  '/boiler-repair': html({ title: 'Boiler repair in Leeds', desc: 'Boilers repaired.', head: canonical('/boiler-repair'), h1: 'Boiler repair in Leeds', body: `<p>${filler('boilers')}</p>` }),
  '/drains': html({ title: 'Blocked drains in Leeds', desc: 'Drains cleared.', head: canonical('/drains'), h1: 'Blocked drains', body: `<p>${filler('drains')}</p>` }),
  '/contact': html({ title: 'Contact Test Plumbing', desc: 'Contact us.', head: canonical('/contact'), h1: 'Contact', body: '<p>Call <a href="tel:01134960100">0113 496 0100</a></p><address>12 Example Street, Leeds LS1 1AA</address>' }),
};

const RIVAL_NAV = '<nav><a href="/">Home</a> <a href="/services/">Services</a> <a href="/faq">FAQ</a></nav>';
export const RIVAL: Routes = {
  '/robots.txt': 'User-agent: *\nDisallow: /secret\n',
  '/': html({ title: 'Rival', h1: 'Rival Plumbing', nav: RIVAL_NAV, body: `<p>${filler('rivals')}</p><a href="/areas/otley">Otley</a> <a href="/secret">Secret</a>` }),
  '/services/': html({ title: 'Services', h1: 'Services', nav: RIVAL_NAV, body: '<h2>Boiler repair</h2><a href="/services/underfloor-heating">More</a>' }),
  '/services/underfloor-heating': html({ title: 'Underfloor heating', h1: 'Underfloor heating in Leeds', nav: RIVAL_NAV, body: filler('floors') }),
  '/areas/otley': html({ title: 'Otley', h1: 'Plumber in Otley', nav: RIVAL_NAV, body: filler('otley') }),
  '/faq': html({ title: 'FAQ', h1: 'Questions', nav: RIVAL_NAV, body: filler('answers') }),
};

export function clientInput(siteUrl: string, more: Partial<ClientInput> = {}): ClientInput {
  return {
    siteUrl, businessType: 'plumber', city: 'Leeds', targetSearches: ['plumber leeds'], competitors: [], observedRankings: [], permissionConfirmed: true, ...more,
  };
}
