import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { problem } from '../src/checks/context.ts';
import { readAnswers } from '../src/fixes/engine.ts';
import { readLogin, WordPress, wordpressKey } from '../src/fixes/wordpress.ts';
import type { ScanFile, ScannedPage } from '../src/output.ts';
import { clientInput } from './fake-site.ts';
import { MemoryStore } from './memory-store.ts';

const SITE = 'https://bakery.test/';
const at = (p: string) => new URL(p, SITE).href;
const page = (p: string, title: string, description: string | null = 'd'): ScannedPage => ({ url: at(p), status: 200, unreadable: null, inSitemap: true, title, description, h1: ['x'], words: 100, noindex: false, canonicals: [] });
const SCAN = {
  coverage: { site: SITE, knownPagesNotVisited: [], stoppedEarly: null },
  pages: [page('/', 'Bakery'), page('/cakes/', 'Cakes &amp; more'.replace('&amp;', '&') + ' – Bakery'), page('/news/', 'Hello', null), page('/shop/', 'Shop')],
  findings: [
    problem('titles', at('/cakes/'), 'medium', 'high', 'Weak.', 'x'), problem('titles', at('/news/'), 'medium', 'high', 'Weak.', 'x'), problem('titles', at('/shop/'), 'medium', 'high', 'Weak.', 'x'),
    problem('descriptions', at('/news/'), 'low', 'high', 'None.', 'x'), problem('broken_links', at('/old/'), 'medium', 'high', 'Broken.', '404'),
    problem('image_alt', SITE, 'low', 'high', 'Images.', '1'), problem('noindex', at('/hidden/'), 'high', 'high', 'Hidden.', 'x'),
  ],
} as unknown as ScanFile;

describe('fixes on a WordPress site', () => {
  const key = wordpressKey('bakery-test');
  const store = new MemoryStore();
  let site: Record<string, { id: number; link: string; title: string; content: string; meta: Record<string, string> }>;
  let anyHtml: boolean;
  let writes: string[];
  /** Fails or changes a save, to see what happens then. */
  let trouble: ((path: string, body: { content?: string }) => 'fail' | 'strip' | null) | null;
  const wordpress: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://bakery.test');
    assert.equal(init?.redirect, 'manual');
    if (new Headers(init?.headers).get('authorization') !== `Basic ${Buffer.from('anna:abcdabcdabcdabcdabcdabcd').toString('base64')}`) return Response.json({ message: 'Nope' }, { status: 401 });
    const path = url.searchParams.get('rest_route')!.replace('/wp/v2/', '');
    if (path === 'users/me') return Response.json({ capabilities: { edit_others_pages: true, unfiltered_html: anyHtml } });
    const show = (p: (typeof site)[string]) => ({ id: p.id, link: p.link, title: { raw: p.title }, content: { raw: p.content }, meta: Object.keys(p.meta).length ? p.meta : [] });
    if (path === 'pages' || path === 'posts') return Response.json(Object.entries(site).filter(([k]) => k.startsWith(path)).map(([, p]) => show(p)));
    const found = site[path]!;
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { title?: string; content?: string; meta?: Record<string, string> };
      writes.push(path);
      const what = trouble?.(path, body) ?? null;
      if (what === 'fail') return Response.json({ message: 'Broken' }, { status: 500 });
      if (body.title !== undefined) found.title = body.title;
      if (body.content !== undefined) found.content = what === 'strip' ? body.content.replace(/<script.*?<\/script>/g, '') : body.content;
      Object.assign(found.meta, body.meta);
    }
    return Response.json(show(found));
  };
  const open = () => new WordPress(store, 'bakery-test', clientInput(SITE), wordpress);
  const all = async () => open().proposals(SCAN);
  const make = async (which: string, form: Record<string, string>) => {
    const p = (await all()).find((x) => x.key === which)!;
    return open().make(p, readAnswers(p, form), () => {});
  };
  before(() => void (process.env[key] = 'anna:abcd abcd abcd abcd abcd abcd'));
  after(() => void delete process.env[key]);
  beforeEach(async () => {
    [anyHtml, writes, trouble] = [true, [], null];
    site = {
      'pages/1': { id: 1, link: SITE, title: 'Home', content: '<p><a class="x" href="/old/">Old</a> <a href="https://bakery.test/old">Too</a> <a href="/old/#top">Part</a></p><img src="/a.jpg"><script>let a;</script>', meta: {} },
      'pages/2': { id: 2, link: at('/cakes/'), title: 'Cakes &amp; more', content: '<a href="/old/">Old</a><img src="b.jpg" alt="">', meta: {} },
      'posts/3': { id: 3, link: at('/news/'), title: 'Hello', content: '', meta: { _yoast_wpseo_title: '', _yoast_wpseo_metadesc: '' } },
      'pages/4': { id: 4, link: at('/shop/'), title: 'Our store', content: '', meta: {} },
    };
    await open().refresh();
  });

  test('only a real application password is accepted, and only over HTTPS', () => {
    assert.equal(readLogin('anna:hunter2'), null);
    assert.equal(readLogin(undefined), null);
    assert.throws(() => new WordPress(store, 'bakery-test', clientInput('http://bakery.test/'), wordpress), /does not use HTTPS/);
  });
  test('offers what WordPress lets it change, and explains the rest', async () => {
    const list = Object.fromEntries((await all()).map((p) => [p.key.replace(SITE, '/'), p]));
    assert.match(list['titles:/cakes/']!.what, /name of the page/);
    assert.match(list['titles:/news/']!.what, /SEO plugin/);
    assert.match(list['titles:/shop/']!.blocked!, /does not open that field/);
    assert.equal(list['descriptions:/news/']!.blocked, null);
    assert.match(list['noindex:/hidden/']!.blocked!, /Settings, Reading/);
    assert.equal(list['image_alt:/']!.fields.length, 1, 'an empty description on purpose is left alone');
  });
  test('making a fix changes nothing; approving changes only that, and undo puts it back', async () => {
    const start = structuredClone(site);
    const fix = await make(`broken_links:${at('/old/')}`, { value: '/cakes/' });
    assert.deepEqual([writes, site], [[], start]);
    await open().send(fix);
    assert.equal(site['pages/1']!.content, start['pages/1']!.content.replace('href="/old/">Old', 'href="/cakes/">Old').replace('https://bakery.test/old', '/cakes/'));
    assert.match(site['pages/2']!.content, /href="\/cakes\/"/);
    await open().undo(fix);
    assert.deepEqual(site, start);
  });
  test('titles, plugin fields and image descriptions', async () => {
    await open().send(await make(`titles:${at('/cakes/')}`, { value: 'Cakes in Leeds' }));
    assert.equal(site['pages/2']!.title, 'Cakes in Leeds');
    await open().send(await make(`descriptions:${at('/news/')}`, { value: 'News.' }));
    assert.equal(site['posts/3']!.meta._yoast_wpseo_metadesc, 'News.');
    await open().send(await make(`image_alt:${SITE}`, { image0: 'A "blue" <van>' }));
    assert.match(site['pages/1']!.content, /<img alt="A &quot;blue&quot; &lt;van&gt;" src="\/a\.jpg">/);
  });
  test('a page that changed in the meantime is left alone', async () => {
    const fix = await make(`titles:${at('/cakes/')}`, { value: 'New' });
    site['pages/2']!.title = 'Changed by Anna';
    await assert.rejects(open().send(fix), /changed in WordPress after you saw this/);
    assert.deepEqual([writes, site['pages/2']!.title], [[], 'Changed by Anna']);
  });
  test('if one part fails or WordPress strips code, everything is put back', async () => {
    const start = structuredClone(site);
    const fix = await make(`broken_links:${at('/old/')}`, { value: '/cakes/' });
    trouble = (path, body) => (path === 'pages/2' && body.content?.includes('/cakes/') ? 'fail' : null);
    await assert.rejects(open().send(fix), /has been put back/);
    assert.deepEqual(site, start);
    trouble = (path, body) => (path === 'pages/1' && body.content?.includes('"/cakes/"') ? 'strip' : null);
    await assert.rejects(open().send(fix), /did not keep the text.*has been put back/);
    assert.deepEqual(site, start);
  });
  test('without the right to save any HTML, page text is not touched', async () => {
    anyHtml = false;
    await open().refresh();
    assert.match((await all()).find((p) => p.check === 'broken_links')!.blocked!, /Use an Administrator/);
  });
  test('a redirect is never followed with the password', async () => {
    const moved = new WordPress(store, 'bakery-test', clientInput(SITE), async () => new Response(null, { status: 301, headers: { location: 'https://www.bakery.test/' } }));
    await assert.rejects(moved.refresh(), /sends visitors on to https:\/\/www\.bakery\.test/);
  });
});
