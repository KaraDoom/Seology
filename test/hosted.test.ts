import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { after, before, describe, test } from 'node:test';
import { problem } from '../src/checks/context.ts';
import { readAnswers } from '../src/fixes/engine.ts';
import { HostedRepo } from '../src/fixes/hosted.ts';
import { readTar } from '../src/fixes/tar.ts';
import type { ScanFile } from '../src/output.ts';
import { MemoryStore } from './memory-store.ts';

/** Builds a tar file the way GitHub does: long names go in a "pax" entry before the file. */
function tar(entries: { name: string; body?: string | Buffer; link?: string }[]): Buffer {
  const blocks: Buffer[] = [];
  const add = (name: string, type: string, body: Buffer, link = '') => {
    const head = Buffer.alloc(512);
    head.write(name.slice(0, 100), 0);
    head.write('0000644\0', 100);
    head.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    head.write('        ', 148);
    head.write(type, 156);
    head.write(link, 157);
    head.write('ustar\x0000', 257);
    head.write(`${head.reduce((n, b) => n + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  };
  for (const e of entries) {
    if (Buffer.byteLength(e.name) > 100) {
      const text = ` path=${e.name}\n`;
      let size = Buffer.byteLength(text);
      size += String(size + String(size).length).length;
      add('pax', 'x', Buffer.from(size + text));
    }
    add(e.name, e.link ? '2' : '0', Buffer.from(e.body ?? ''), e.link);
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

const SITE = 'https://shop.test/';
const LONG = `root/app/${'a-very-long-folder-name/'.repeat(6)}page.tsx`;
const PAGE = 'export default function Page() {\n  return <main><h2>Welcome</h2></main>;\n}\n';
const SCAN = {
  coverage: { site: SITE, knownPagesNotVisited: [], stoppedEarly: null },
  pages: [{ url: SITE, status: 200, title: 'Shop', description: 'x', h1: [], words: 100, noindex: false, canonicals: [], inSitemap: false, unreadable: null }],
  findings: [problem('titles', SITE, 'medium', 'high', 'Weak title.', 'Shop'), problem('sitemap', SITE, 'low', 'high', 'No sitemap was found.', '404')],
} as unknown as ScanFile;

describe('fixes through GitHub alone, without Git', () => {
  const store = new MemoryStore();
  const calls: { path: string; method: string; body: Record<string, unknown> | null }[] = [];
  let files = [{ name: 'root/package.json', body: '{"dependencies":{"next":"16"}}' }, { name: 'root/app/page.tsx', body: PAGE }, { name: LONG, body: PAGE }, { name: 'root/app/odd.tsx', body: Buffer.from([0xff, 0xfe, 0x41]) }, { name: 'root/node_modules/x/index.js', body: 'x' }] as { name: string; body?: string | Buffer; link?: string }[];
  const github: typeof fetch = async (url, init) => {
    const path = String(url).replace('https://api.github.com/repos/owner/shop', '');
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ path, method: init?.method ?? 'GET', body });
    if (path === '') return Response.json({ default_branch: 'main' });
    if (path === '/commits/main') return Response.json({ sha: 'c0' });
    if (path === '/tarball/c0') return new Response(new Uint8Array(gzipSync(tar(files))));
    if (path === '/git/commits/c0') return Response.json({ tree: { sha: 't0' } });
    if (path === '/git/trees') return Response.json({ sha: 't1' });
    if (path === '/git/commits') return Response.json({ sha: 'c1' });
    if (path === '/git/refs') return Response.json({}, { status: 201 });
    if (path === '/pulls') return Response.json({ html_url: 'https://github.com/owner/shop/pull/9' }, { status: 201 });
    return Response.json({ message: 'Not Found' }, { status: 404 });
  };
  const repo = () => new HostedRepo(store, 'shop-test', 'https://github.com/owner/shop', { fetch: github });
  const make = async (key: string, form: Record<string, string> = {}) => {
    const r = repo();
    const p = (await r.proposals(SCAN)).find((x) => x.key.startsWith(key))!;
    return r.make(p, readAnswers(p, form), () => {});
  };
  const old = process.env.GITHUB_TOKEN;
  before(() => void delete process.env.GITHUB_TOKEN);
  after(() => void (old === undefined ? delete process.env.GITHUB_TOKEN : (process.env.GITHUB_TOKEN = old)));

  test('reads long names, leaves out packages and files that are not UTF-8', async () => {
    assert.deepEqual([...readTar(tar([{ name: LONG, body: 'hello' }]))].filter((e) => e.kind === 'file').map((e) => [e.name, e.body.toString()]), [[LONG, 'hello']]);
    assert.equal(await repo().exists(), false);
    assert.equal(await repo().refresh(), 'main');
    assert.equal(await repo().exists(), true);
  });
  test('makes the change without telling GitHub, and says that nothing was built', async () => {
    calls.length = 0;
    const fix = await make('titles:', { value: 'Plumber in Leeds' });
    assert.equal(calls.length, 0);
    assert.match(fix.diff, /^\+.*title: "Plumber in Leeds"/m);
    assert.deepEqual(fix.checks.map((c) => c.result), ['skipped', 'skipped']);
    await assert.rejects(repo().send(fix, ''), /Set GITHUB_TOKEN/);
    assert.equal(calls.length, 0);
  });
  test('approval sends exactly that change to a new branch, never to the main one', async () => {
    process.env.GITHUB_TOKEN = 'made-up';
    const fix = await make('titles:', { value: 'Plumber in Leeds' });
    calls.length = 0;
    const pr = await repo().send(fix, 'Weak title.');
    assert.deepEqual([pr.url, pr.opened], ['https://github.com/owner/shop/pull/9', true]);
    const writes = calls.filter((c) => c.method !== 'GET');
    assert.deepEqual(writes.map((c) => c.path), ['/git/trees', '/git/commits', '/git/refs', '/pulls']);
    assert.deepEqual((writes[0]!.body!.tree as { path: string; content: string }[]).map((t) => [t.path, t.content]), [['app/page.tsx', fix.changes!['app/page.tsx']]]);
    assert.equal(writes[2]!.body!.ref, `refs/heads/${fix.branch}`);
    assert.match(fix.branch, /^seology\//);
    await assert.rejects(repo().send({ ...fix, branch: 'main' }, ''), /Only a fix branch/);
    delete process.env.GITHUB_TOKEN;
  });
  test('nothing is written through a link in the repository', async () => {
    files = [...files, { name: 'root/public', link: '/etc' }];
    await repo().refresh();
    await assert.rejects(make('sitemap:'), /through a link/);
  });
  test('a repository that cannot be read says what is missing', async () => {
    const other = new HostedRepo(store, 'shop-test', 'https://github.com/owner/other', { fetch: async () => Response.json({ message: 'Not Found' }, { status: 404 }) });
    await assert.rejects(other.refresh(), /private repository needs GITHUB_TOKEN/);
  });
});
