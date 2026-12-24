import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { buildContext, type Context } from '../src/checks/context.ts';
import { runChecks } from '../src/checks/index.ts';
import type { CrawlLimits } from '../src/config.ts';
import { crawl } from '../src/crawl/crawler.ts';
import type { ScanFile } from '../src/output.ts';
import { summary } from '../src/output.ts';
import { scan } from '../src/scan.ts';
import type { Finding } from '../src/types.ts';
import { clientInput, FAULTY, filler, HEALTHY, html, RIVAL, serve, type FakeSite, type Routes } from './fake-site.ts';

const FAST: CrawlLimits = { maxPages: 100, delayMs: 1, timeoutMs: 2000, maxBytes: 200_000 };

/** Crawls a made-up site and runs the site checks on it. */
async function check(routes: Routes, limits: Partial<CrawlLimits> = {}, input = {}) {
  const site = await serve(routes);
  try {
    const ctx = buildContext(clientInput(site.origin, input), await crawl(site.origin, { limits: { ...FAST, ...limits } }));
    return { ctx, findings: runChecks(ctx), log: site.log, origin: site.origin };
  } finally {
    await site.close();
  }
}
const of = (findings: Finding[], id: string) => findings.filter((f) => f.check === id);

describe('a site with faults', () => {
  let site: FakeSite;
  let rival: FakeSite;
  let result: { scan: ScanFile; ctx: Context };
  const has = (id: string, path: string, severity: string, evidence: RegExp) => {
    const hit = result.scan.findings.find((f) => f.check === id && f.url === site.origin + path && f.severity === severity && evidence.test(f.evidence));
    assert.ok(hit, `expected ${severity} ${id} on ${path}, got:\n${JSON.stringify(of(result.scan.findings, id), null, 1)}`);
  };

  before(async () => {
    [site, rival] = await Promise.all([serve(FAULTY), serve(RIVAL)]);
    const input = clientInput(site.origin, { targetSearches: ['emergency plumber leeds', 'boiler repair', 'drain clearing'], competitors: [rival.origin] });
    result = await scan(input, { client: FAST, competitor: { ...FAST, maxPages: 15 } });
  });
  after(async () => {
    await Promise.all([site.close(), rival.close()]);
  });

  test('finds pages hidden with noindex', () => has('noindex', '/hidden', 'high', /noindex, follow/));
  test('finds a sitemap that contradicts noindex', () => has('sitemap', '/hidden', 'medium', /noindex/));
  test('finds a sitemap page blocked by robots.txt', () => has('robots_txt', '/private/offer', 'medium', /robots\.txt/));
  test('finds a page that names the start page as its main version', () => has('canonical', '/points-home', 'high', /canonical/));
  test('finds server errors', () => has('status_codes', '/crash', 'high', /500/));
  test('finds broken links and where they are', () => has('broken_links', '/broken', 'medium', /404, linked from http/));
  test('finds redirect chains and loops', () => {
    has('redirects', '/old-page', 'low', /old-page \(302\) -> .*older-page \(301\) -> .*boiler-repair/);
    has('redirects', '/loop-a', 'high', /loop-b/);
  });
  test('finds a page nobody links to only as not checked, because one page needs JavaScript', () => {
    assert.deepEqual(of(result.scan.findings, 'internal_links').filter((f) => f.status === 'problem'), []);
    assert.match(of(result.scan.findings, 'internal_links')[0]!.evidence, /a link could have been missed/);
  });
  test('finds missing, vague and shared titles', () => {
    has('titles', '/drains', 'medium', /No <title>/);
    has('titles', '/', 'medium', /"Home"/);
    has('titles', '/twin-a', 'medium', /twin-b/);
  });
  test('finds a missing main heading, description and alt text', () => {
    has('headings', '/drains', 'low', /No <h1>/);
    has('descriptions', '/', 'low', /1 page/);
    has('image_alt', '/', 'low', /1 of 2 images: \/van\.jpg/);
  });
  test('finds thin and duplicate pages', () => {
    has('thin_pages', '/drains', 'low', /4 words/);
    has('duplicate_pages', '/twin-a', 'medium', /twin-b/);
  });
  test('finds broken structured data and a phone number that does not match', () => {
    has('structured_data', '/', 'medium', /JSON/);
    has('contact_details', '/', 'medium', /0113 496 0999.*0113 496 0100|0113 496 0999.*441134960100/);
  });
  test('compares pages with the target searches', () => {
    has('target_searches', '/', 'high', /emergency, plumber, leeds/);
    has('target_searches', '/drains', 'medium', /drain, clearing/);
    assert.ok(of(result.scan.findings, 'target_searches').some((f) => f.status === 'passed' && f.url.endsWith('/boiler-repair')));
  });
  test('says a page that needs JavaScript was not checked, and does not judge it', () => {
    assert.equal(of(result.scan.findings, 'javascript')[0]?.url, `${site.origin}/app`);
    assert.ok(!result.scan.findings.some((f) => f.status === 'problem' && f.url.endsWith('/app')));
  });
  test('does not visit blocked, action or repeated addresses, and does not download files', () => {
    const paths = site.log.map((l) => l.path);
    for (const path of ['/private/area', '/private/offer', '/logout', '/van.jpg', '/app.js']) assert.ok(!paths.includes(path), path);
    assert.equal(paths.filter((p) => p === '/boiler-repair').length, 2, 'once by link and once at the end of a redirect');
  });
  test('compares with the competitor and respects its robots.txt', () => {
    const at = (id: string) => of(result.scan.findings, id).filter((f) => f.status === 'problem').map((f) => f.evidence).join('\n');
    assert.match(at('competitor_services'), /Underfloor heating/);
    assert.doesNotMatch(at('competitor_services'), /Boiler repair/);
    assert.match(at('competitor_locations'), /Otley/);
    assert.match(at('competitor_content'), /faq/);
    assert.ok(!rival.log.some((l) => l.path === '/secret'));
  });
  test('says mobile speed was not checked for a site Google cannot reach', () => {
    assert.equal(of(result.scan.findings, 'mobile_speed')[0]?.status, 'not_checked');
  });
  test('every finding has a URL and evidence, and only problems have a severity', () => {
    for (const f of result.scan.findings) {
      assert.ok(URL.canParse(f.url) && f.evidence && f.message, JSON.stringify(f));
      assert.equal(f.severity !== null, f.status === 'problem');
      assert.equal(f.confidence === null, f.status === 'not_checked');
    }
  });
  test('the summary lists what was not checked', () => {
    assert.match(summary(result.scan, result.ctx), /NOT CHECKED[\s\S]*Google Business Profile/);
  });
});

test('a healthy site has no problems', async () => {
  const { findings } = await check(HEALTHY, {}, { targetSearches: ['plumber leeds', 'boiler repair leeds'] });
  assert.deepEqual(findings.filter((f) => f.status === 'problem'), []);
  assert.ok(findings.filter((f) => f.status === 'passed').length >= 17);
});

describe('when something cannot be read, nothing is called passed', () => {
  const nothingPassed = (findings: Finding[]) => assert.deepEqual(findings.filter((f) => f.status === 'passed'), []);

  test('robots.txt gives a server error', async () => {
    const { findings, log } = await check({ ...HEALTHY, '/robots.txt': { status: 503, headers: { 'retry-after': '60' } } });
    nothingPassed(findings);
    assert.equal(of(findings, 'robots_txt')[0]?.severity, 'critical');
    assert.deepEqual([...new Set(log.map((l) => l.path))], ['/robots.txt']);
  });
  test('the start page is behind bot protection', async () => {
    const { findings } = await check({ ...HEALTHY, '/': { status: 403, headers: { 'cf-mitigated': 'challenge' } } });
    nothingPassed(findings.filter((f) => f.check !== 'robots_txt'));
    assert.match(of(findings, 'status_codes')[0]!.evidence, /Cloudflare/);
  });
  test('the server is down', async () => {
    const site = await serve({});
    await site.close();
    const ctx = buildContext(clientInput(site.origin), await crawl(site.origin, { limits: FAST }));
    nothingPassed(runChecks(ctx));
  });
  test('robots.txt forbids everything', async () => {
    const { findings, log } = await check({ ...HEALTHY, '/robots.txt': 'User-agent: *\nDisallow: /' });
    nothingPassed(findings);
    assert.equal(of(findings, 'robots_txt')[0]?.severity, 'critical');
    assert.deepEqual(log.map((l) => l.path), ['/robots.txt']);
  });
  test('a check breaks', async () => {
    const { ctx } = await check(HEALTHY);
    const findings = runChecks(ctx, [{ id: 'titles', title: '', run: () => { throw new Error('boom'); } }]);
    assert.equal(of(findings, 'titles')[0]?.status, 'not_checked');
    assert.match(of(findings, 'titles')[0]!.evidence, /boom/);
  });
  test('the start page is an empty JavaScript shell', async () => {
    const { findings } = await check({ '/': FAULTY['/app']! });
    for (const id of ['titles', 'headings', 'thin_pages', 'image_alt', 'contact_details', 'structured_data']) {
      assert.deepEqual(of(findings, id).map((f) => f.status), ['not_checked'], id);
    }
  });
});

describe('crawling politely', () => {
  test('stops at the page limit and says what was left', async () => {
    const { ctx, findings, log } = await check(FAULTY, { maxPages: 3 });
    assert.equal(ctx.crawl.pages.length + ctx.crawl.redirects.length <= 3, true);
    assert.ok(log.length <= 6);
    assert.match(of(findings, 'coverage')[0]!.evidence, /known pages not visited/);
  });
  test('waits between requests', async () => {
    const { log } = await check(HEALTHY, { delayMs: 60 });
    for (let i = 1; i < log.length; i++) assert.ok(log[i]!.at - log[i - 1]!.at >= 55, `gap ${log[i]!.at - log[i - 1]!.at} ms`);
    assert.match(log[0]!.agent, /^SeologyBot\//);
  });
  test('refuses a crawl delay that is too long to finish', async () => {
    const { ctx, log } = await check({ ...HEALTHY, '/robots.txt': 'User-agent: *\nCrawl-delay: 120' });
    assert.match(ctx.crawl.stopped!, /120 seconds/);
    assert.equal(log.length, 1);
  });
  test('does not follow a redirect to another domain', async () => {
    const other = await serve(HEALTHY);
    const { ctx, findings } = await check({ '/': { status: 301, headers: { location: `${other.origin}/` } } });
    await other.close();
    assert.equal(other.log.length, 0);
    assert.match(ctx.crawl.stopped!, /another domain/);
    assert.equal(of(findings, 'redirects')[0]?.severity, 'high');
  });
  test('does not scan without permission', async () => {
    const site = await serve(HEALTHY);
    await assert.rejects(scan(clientInput(site.origin, { permissionConfirmed: false })), /permission/);
    await site.close();
    assert.equal(site.log.length, 0);
  });
  test('gives up after five refusals in a row', async () => {
    const pages = Array.from({ length: 12 }, (_, i) => `/p${i}`);
    const routes: Routes = { '/': html({ title: 'T', h1: 'H', body: pages.map((p) => `<a href="${p}">x</a>`).join('') + filler('x') }) };
    for (const p of pages) routes[p] = { status: 403 };
    const { ctx } = await check(routes);
    assert.match(ctx.crawl.stopped!, /five pages in a row/);
  });
});

test('a noindex start page is critical, also when set in a header', async () => {
  const page = HEALTHY['/'] as string;
  const { findings } = await check({ ...HEALTHY, '/': { headers: { 'x-robots-tag': 'noindex' }, body: page } });
  assert.equal(of(findings, 'noindex')[0]?.severity, 'critical');
});

test('a page nobody links to is reported when every page was read', async () => {
  const { findings, origin } = await check({ ...HEALTHY, '/sitemap.xml': '<urlset><url><loc>ORIGIN/lonely</loc></url></urlset>', '/lonely': FAULTY['/lonely']! });
  assert.deepEqual(of(findings, 'internal_links').map((f) => [f.status, f.url]), [['problem', `${origin}/lonely`]]);
});
