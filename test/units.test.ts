import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { findAddress, findPhones } from '../src/checks/business.ts';
import { tidy } from '../src/checks/context.ts';
import { containsAll, keywords } from '../src/checks/words.ts';
import { parseRanking, parseRepo, parseSite, readForm } from '../src/client.ts';
import { dataDir, projectDir } from '../src/config.ts';
import { readPage } from '../src/crawl/page.ts';
import { isAction, isPrivateHost, normalizeUrl, sameAddress, sameSite } from '../src/crawl/url.ts';
import { readAnswer } from '../src/speed.ts';
import type { ScanFile } from '../src/output.ts';
import { compareScans } from '../src/compare.ts';
import { problem } from '../src/checks/context.ts';

const read = (body: string | Buffer, headers: Record<string, string> = {}) =>
  readPage(Buffer.from(body as string), new Headers({ 'content-type': 'text/html', ...headers }), 'https://example.com/dir/');

describe('addresses', () => {
  test('are cleaned of fragments and ad tracking', () => {
    assert.equal(normalizeUrl('../a?utm_source=x&id=2#top', 'https://example.com/dir/'), 'https://example.com/a?id=2');
    assert.equal(normalizeUrl('mailto:a@example.com'), null);
    assert.equal(normalizeUrl('javascript:void(0)', 'https://example.com'), null);
  });
  test('are compared by domain', () => {
    assert.ok(sameSite('http://www.example.com/a', 'https://example.com/'));
    assert.ok(!sameSite('https://shop.example.com/', 'https://example.com/'));
    assert.ok(!sameSite('https://example.com.evil.test/', 'https://example.com/'));
    assert.ok(sameAddress('http://www.example.com/a/', 'https://example.com/a'));
  });
  test('that change something are recognised', () => {
    assert.ok(isAction('https://example.com/shop?add-to-cart=5') && isAction('https://example.com/logout'));
    assert.ok(!isAction('https://example.com/logout-doors'));
  });
  test('on a private network are recognised', () => {
    for (const h of ['localhost', '127.0.0.1', '192.168.1.1', '10.0.0.1', '[::1]']) assert.ok(isPrivateHost(`http://${h}/`), h);
    for (const h of ['fdlawyers.com', '10.example.com', '8.8.8.8']) assert.ok(!isPrivateHost(`http://${h}/`), h);
  });
});

describe('reading a page', () => {
  test('ignores titles in drawings, comments and hidden text', () => {
    const p = read('<svg><title>Icon</title></svg><!-- <h1>No</h1> --><title>Real &amp; true</title><body><p hidden>secret</p><ul><li>One</li><li>Two</li></ul><script>var x</script>');
    assert.equal(p.title, 'Real & true');
    assert.equal(p.headings.length, 0);
    assert.equal(p.text, 'One Two');
  });
  test('counts only noindex rules that apply to Google', () => {
    assert.equal(read('<meta name="robots" content="NONE">').noindex.length, 1);
    assert.equal(read('<meta name="robots" content="index, follow">').noindex.length, 0);
    assert.equal(read('<meta name="bingbot" content="noindex">').noindex.length, 0);
    assert.equal(read('', { 'x-robots-tag': 'bingbot: noindex' }).noindex.length, 0);
    assert.equal(read('', { 'x-robots-tag': 'googlebot: nofollow, noindex' }).noindex.length, 1);
    assert.equal(read('', { 'x-robots-tag': 'unavailable_after: 25 Jun 2030 15:00:00 PST, noindex' }).noindex.length, 1);
  });
  test('uses the base address and canonical header', () => {
    const p = read('<base href="/other/"><a href="x">X</a>', { link: '<https://example.com/main>; rel="canonical"' });
    assert.equal(p.links[0]?.url, 'https://example.com/other/x');
    assert.deepEqual(p.canonicals, ['https://example.com/main']);
  });
  test('reads older text encodings', () => {
    assert.equal(read(Buffer.from('<title>Caf\xe9</title>', 'latin1'), { 'content-type': 'text/html; charset=iso-8859-1' }).title, 'Café');
  });
  test('finds business facts nested in structured data', () => {
    const p = read('<script type="application/ld+json">{"@graph":[{"@type":"Plumber","name":"A"}]}</script>');
    assert.equal(p.structuredData.nodes[0]?.name, 'A');
  });
  test('survives a page nested 50,000 levels deep', () => {
    assert.equal(read(`${'<div>'.repeat(50_000)}deep`).text, 'deep');
  });
});

describe('phone numbers and addresses', () => {
  test('are found in text', () => {
    assert.deepEqual(findPhones('Call 0113 496 0100 or (555) 010-2233 or +1 555-010-2233.'), ['0113 496 0100', '(555) 010-2233', '+1 555-010-2233']);
    assert.match(findAddress('Visit 12 Example Street, Leeds')!, /12 Example Street/);
    assert.match(findAddress('Leeds LS1 1AA')!, /LS1 1AA/);
  });
  test('are not confused with dates, prices and years', () => {
    assert.deepEqual(findPhones('2019 - 2024, 24.12.2026, 1,250,000 sold, 100 200 300'), []);
    assert.equal(findAddress('We have 20 years of experience on the road'), null);
  });
});

test('search words ignore filler, plurals and accents', () => {
  assert.deepEqual(keywords('the best Plumbers near me in Leeds'), ['plumber', 'leed']);
  assert.ok(containsAll('Leeds plumber', keywords('plumbers in leeds')));
  assert.ok(!containsAll('Leeds', keywords('plumbers in leeds')));
  assert.ok(containsAll('Zurich', keywords('Zürich')));
});

test('text from a website cannot send commands to the terminal', () => {
  assert.equal(tidy('a\u001b[31mred\nline'), 'a [31mred line');
});

describe('mobile speed answers', () => {
  const answer = (score: number | null) => ({ lighthouseResult: { categories: { performance: { score } }, audits: { 'largest-contentful-paint': { displayValue: '6.1 s' } } } });
  test('become findings', () => {
    assert.equal(readAnswer('https://example.com/', answer(0.31)).severity, 'medium');
    assert.match(readAnswer('https://example.com/', answer(0.31)).evidence, /31 of 100.*6\.1 s/);
    assert.equal(readAnswer('https://example.com/', answer(0.95)).status, 'passed');
  });
  test('without a score are not checked', () => {
    assert.equal(readAnswer('https://example.com/', answer(null)).status, 'not_checked');
    assert.equal(readAnswer('https://example.com/', { lighthouseResult: { runtimeError: { message: 'NO_FCP' } } }).status, 'not_checked');
  });
});

describe('client details', () => {
  test('are read from what was typed', () => {
    assert.equal(parseSite('example.com'), 'https://example.com/');
    assert.equal(parseSite('not a site'), null);
    assert.deepEqual(parseRanking('boiler repair leeds = 14', '2026-01-05'), { search: 'boiler repair leeds', position: 14, date: '2026-01-05' });
    assert.equal(parseRanking('boiler repair leeds = none', '2026-01-05')?.position, null);
    assert.equal(parseRanking('boiler repair leeds', '2026-01-05'), null);
  });
  test('with mistakes are refused with a clear reason', () => {
    assert.match(readForm({}, '2026-01-05').faults.join('\n'), /website[\s\S]*city[\s\S]*permission/);
    const good = { siteUrl: 'example.com', businessType: 'plumber', city: 'Leeds', permission: 'yes' };
    assert.deepEqual(readForm(good, '2026-01-05').faults, []);
    assert.match(readForm({ ...good, competitors: 'a.com\nb.com\nc.com\nd.com' }, '2026-01-05').faults.join(), /up to 3/);
    assert.match(readForm({ ...good, repoUrl: 'https://evil.test/a/b' }, '2026-01-05').faults.join(), /GitHub address/);
  });
  test('accept only plain GitHub repository addresses', () => {
    assert.deepEqual(parseRepo('https://github.com/a-b/site.web'), { owner: 'a-b', name: 'site.web' });
    for (const bad of ['https://github.com/a/..', 'https://github.com/a/b/c', 'https://github.com/--upload-pack=x/b', 'https://github.com.evil.test/a/b', 'git@github.com:a/b']) assert.equal(parseRepo(bad), null, bad);
  });
  test('cannot be saved inside the project folder', () => {
    const old = process.env.DATA_DIR;
    process.env.DATA_DIR = path.join(projectDir(), 'data');
    try {
      assert.throws(() => dataDir(), /outside the project/);
    } finally {
      if (old === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = old;
    }
  });
});

test('a problem counts as fixed only when the new scan looked at the page again', () => {
  const at = (path: string) => `https://example.com${path}`;
  const file = (findings: ReturnType<typeof problem>[], read: string[]) => ({
    coverage: { site: at('/'), stoppedEarly: null, knownPagesNotVisited: read.length < 3 ? [at('/c')] : [] },
    pages: read.map((p) => ({ url: at(p), title: 'x', words: 5 })),
    findings: [...findings, { check: 'titles', status: 'passed', url: at('/'), message: '', evidence: '', severity: null, confidence: 'high' }],
  }) as unknown as ScanFile;
  const title = (path: string) => problem('titles', at(path), 'medium', 'high', 'No title.', 'none');
  const result = compareScans(file([title('/a'), title('/b'), title('/c')], ['/a', '/b', '/c']), file([title('/b'), title('/d')], ['/a', '/b']));
  const urls = (list: { url: string }[]) => list.map((f) => f.url);
  assert.deepEqual(urls(result.fixed), [at('/a')]);
  assert.deepEqual(urls(result.still), [at('/b')]);
  assert.deepEqual(urls(result.added), [at('/d')]);
  assert.deepEqual(result.unknown.map((u) => u.finding.url), [at('/c')]);
});
