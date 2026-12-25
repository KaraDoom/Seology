import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { problem } from '../src/checks/context.ts';
import { removeNoindex, setMetadata } from '../src/fixes/code.ts';
import { Clone, proposalsFor, readAnswers, type Fix } from '../src/fixes/engine.ts';
import type { ScanFile, ScannedPage } from '../src/output.ts';

const SITE = 'https://shop.test/';
const PAGE = (body: string, head = '') => `${head}export default function Page() {\n  return (\n    <main>\n      ${body}\n    </main>\n  );\n}\n`;

const REPO: Record<string, string> = {
  // A stand-in for Next.js, so the test needs no internet.
  'stub/package.json': '{ "name": "next", "version": "0.0.0" }',
  'package.json': JSON.stringify({ name: 'shop', dependencies: { next: 'file:./stub' }, scripts: { build: 'node build.js', test: 'node -e "process.exit(0)"' } }),
  'build.js': `for (const k of ['GEMINI_API_KEY', 'GITHUB_TOKEN']) if (process.env[k]) throw new Error('A key leaked');\nconst { readFileSync } = require('node:fs');\nif (readFileSync('app/page.tsx', 'utf8').includes('BREAKS')) throw new Error('Bad title');\nconsole.log('Built');\n`,
  '.gitignore': 'node_modules\npackage-lock.json\n',
  'app/layout.tsx': `export const metadata = { title: 'Shop', robots: { index: false, follow: true } };\nexport default function Layout({ children }: { children: React.ReactNode }) {\n  return <html lang="en"><body>{children}</body></html>;\n}\n`,
  'app/page.tsx': PAGE('<h2>Welcome</h2>\n      <a href="/gone">Offers</a>\n      <img src="/van.jpg" />'),
  'app/(shop)/drains/page.tsx': PAGE('<h1>Drains</h1>', "import type { Metadata } from 'next';\n\nexport const metadata: Metadata = {\n  title: 'Shop',\n  description: 'Old',\n};\n\n"),
  'app/blog/[slug]/page.tsx': PAGE('<h1>Post</h1>'),
  'app/client/page.tsx': `'use client';\n${PAGE('<h1>App</h1>')}`,
  'public/robots.txt': 'User-agent: *\nDisallow: /drains\n',
};

const scanned = (p: string, more: Partial<ScannedPage> = {}): ScannedPage => ({ url: new URL(p, SITE).href, status: 200, unreadable: null, inSitemap: false, title: 'Shop', description: null, h1: ['x'], words: 200, noindex: false, canonicals: [], ...more });
const at = (p: string) => new URL(p, SITE).href;
const SCAN = {
  coverage: { site: SITE, knownPagesNotVisited: [], stoppedEarly: null },
  pages: [scanned('/'), scanned('/drains'), scanned('/blog/a', { title: null }), scanned('/client', { title: null }), scanned('/gone', { status: 404 })],
  findings: [
    problem('noindex', at('/'), 'critical', 'high', 'Hidden.', 'noindex'),
    problem('robots_txt', at('/drains'), 'high', 'high', 'Blocked.', 'Disallow'),
    problem('titles', at('/'), 'medium', 'high', 'Shared title.', 'Shop'),
    problem('titles', at('/blog/a'), 'medium', 'high', 'No title.', 'none'),
    problem('titles', at('/client'), 'medium', 'high', 'No title.', 'none'),
    problem('headings', at('/'), 'low', 'high', 'No main heading.', 'No <h1>'),
    problem('broken_links', at('/gone'), 'medium', 'high', 'Broken.', '404'),
    problem('image_alt', at('/'), 'low', 'high', 'Images.', '1 of 1'),
    problem('sitemap', at('/'), 'low', 'high', 'No sitemap was found.', '404'),
    problem('structured_data', at('/'), 'low', 'medium', 'The site does not describe the business.', 'none'),
  ],
} as unknown as ScanFile;

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

describe('fixes in a Next.js repository', () => {
  let dir: string;
  let remote: string;
  let clone: Clone;
  const oldToken = process.env.GITHUB_TOKEN;
  const sent: { url: string; body: { head: string; base: string } }[] = [];
  const log: string[] = [];
  const find = async (key: string) => {
    const p = (await proposalsFor(clone, SCAN)).find((x) => x.key.startsWith(key));
    assert.ok(p, key);
    return p;
  };
  const make = async (key: string, form: Record<string, string> = {}): Promise<Fix> => clone.make(await find(key), readAnswers(await find(key), form), (l) => log.push(l));

  before(async () => {
    delete process.env.GITHUB_TOKEN;
    process.env.GEMINI_API_KEY ??= '';
    dir = await mkdtemp(path.join(tmpdir(), 'seology-'));
    const work = path.join(dir, 'work');
    remote = path.join(dir, 'remote.git');
    for (const [file, text] of Object.entries(REPO)) {
      await mkdir(path.dirname(path.join(work, file)), { recursive: true });
      await writeFile(path.join(work, file), text);
    }
    git(work, 'init', '-q', '-b', 'main');
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', 'Start');
    git(dir, 'clone', '-q', '--bare', work, remote);
    clone = new Clone(path.join(dir, 'repos'), 'shop-test', 'https://github.com/owner/shop', {
      remote: () => remote,
      fetch: async (url, init) => {
        sent.push({ url: String(url), body: JSON.parse(String(init!.body)) });
        return Response.json({ html_url: 'https://github.com/owner/shop/pull/7' }, { status: 201 });
      },
    });
    assert.equal(await clone.refresh(), 'main');
  });
  after(async () => {
    if (oldToken !== undefined) process.env.GITHUB_TOKEN = oldToken;
    else delete process.env.GITHUB_TOKEN;
    await rm(dir, { recursive: true, force: true });
  });

  test('a title you enter goes on its own branch, is built and tested, and is not sent', async () => {
    const fix = await make('titles:https://shop.test/', { value: 'Plumber in "Leeds"' });
    assert.match(fix.branch, /^seology\/titles-/);
    assert.match(fix.diff, /^\+ {2}title: "Plumber in \\"Leeds\\"",$/m);
    assert.deepEqual(fix.files, ['app/page.tsx']);
    assert.deepEqual(fix.checks.map((c) => [c.name, c.result]), [['Install', 'passed'], ['Build', 'passed'], ['Tests', 'passed']]);
    assert.equal(git(remote, 'branch', '--list'), '* main');
    assert.match(await readFile(path.join(clone.dir, 'app/page.tsx'), 'utf8'), /^export default/, 'the clone is back on the main branch');
  });
  test('a fix that breaks the build is shown as failed, but a site that was broken already is not blamed on it', async () => {
    const bad = await make('titles:https://shop.test/', { value: 'BREAKS' });
    const build = bad.checks.find((c) => c.name === 'Build')!;
    assert.equal(build.result, 'failed');
    assert.match(build.output, /Bad title/);
    assert.doesNotMatch(build.output, /also fails without/);
  });
  test('approval sends only that branch and opens a pull request', async () => {
    process.env.GITHUB_TOKEN = 'made-up-token';
    try {
      const before = git(remote, 'rev-parse', 'main');
      const fix = await make('noindex:');
      assert.match(fix.diff, /^-.*robots: \{ index: false/m);
      const pr = await clone.send(fix, 'Hidden.');
      assert.deepEqual([pr.url, pr.opened], ['https://github.com/owner/shop/pull/7', true]);
      assert.equal(sent[0]!.url, 'https://api.github.com/repos/owner/shop/pulls');
      assert.deepEqual([sent[0]!.body.head, sent[0]!.body.base], [fix.branch, 'main']);
      assert.equal(git(remote, 'rev-parse', 'main'), before);
      assert.equal(git(remote, 'rev-parse', fix.branch), fix.commit);
      await assert.rejects(clone.send({ ...fix, branch: 'main' }, ''), /Only a fix branch/);
      await assert.rejects(clone.send({ ...fix, commit: 'x' }, ''), /changed after you saw it/);
      assert.doesNotMatch(await readFile(path.join(clone.dir, '.git/config'), 'utf8'), /made-up|extraheader/i);
    } finally {
      delete process.env.GITHUB_TOKEN;
    }
  });

  const changes = async (key: string, form: Record<string, string> = {}) => (await find(key)).make(readAnswers(await find(key), form));
  test('robots.txt, headings, links, images, sitemap and structured data', async () => {
    assert.equal((await changes('robots_txt:')).get('public/robots.txt'), 'User-agent: *\n');
    assert.match((await changes('headings:')).get('app/page.tsx')!, /<h1>Welcome<\/h1>/);
    assert.match((await changes('broken_links:', { value: '/drains' })).get('app/page.tsx')!, /<a href="\/drains">/);
    assert.match((await changes('image_alt:', { image0: 'Our "blue" van' })).get('app/page.tsx')!, /<img alt=\{"Our \\"blue\\" van"\} src=/);
    const map = (await changes('sitemap:')).get('public/sitemap.xml')!;
    assert.match(map, /<loc>https:\/\/shop\.test\/drains<\/loc>/);
    assert.doesNotMatch(map, /gone/);
    const facts = (await changes('structured_data:', { name: 'Shop </script><b>', phone: '+44 113 496 0100' })).get('app/page.tsx')!;
    assert.match(facts, /\+44 113 496 0100/);
    assert.doesNotMatch(facts, /<\/script>/);
    assert.doesNotMatch(facts, /PostalAddress/, 'no address is made up');
  });
  test('missing facts and wrong links are refused', async () => {
    await assert.rejects(async () => readAnswers(await find('structured_data:'), {}), /never makes up facts/);
    await assert.rejects(changes('broken_links:', { value: '/nowhere' }), /not a working page/);
    await assert.rejects(changes('broken_links:', { value: '//evil.test' }), /starts with/);
  });
  test('what cannot be done safely is left to a developer, with the reason', async () => {
    assert.match((await find('titles:https://shop.test/blog/a')).blocked!, /serves many pages/);
    assert.match((await find('titles:https://shop.test/client')).blocked!, /runs in the browser/);
  });
  test('a link in the repository that points elsewhere is not written through', async () => {
    const outside = path.join(dir, 'outside');
    await mkdir(outside);
    const work = path.join(dir, 'work');
    await rm(path.join(work, 'public'), { recursive: true });
    await symlink(outside, path.join(work, 'public'));
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', 'Link');
    git(work, 'push', '-q', remote, 'main');
    await clone.refresh();
    await assert.rejects(make('sitemap:'), /through a link/);
  });
});

test('metadata made by code is not touched', () => {
  const code = 'export async function generateMetadata() { return {}; }\nexport default function P() { return <p />; }\n';
  assert.ok('reason' in setMetadata(code, 'page.tsx', ['title'], 'x'));
  assert.equal(removeNoindex('export const metadata = { robots: { index: true } };\n', 'page.tsx'), null);
  assert.equal(removeNoindex("export const metadata = {\n  title: 'a',\n  robots: 'noindex',\n};\n", 'page.tsx'), "export const metadata = {\n  title: 'a',\n};\n");
});
