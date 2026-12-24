import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { toNumber } from '../src/data/csv.ts';
import { importData } from '../src/data/import.ts';
import { buildSections, type Section } from '../src/data/sections.ts';
import { MemoryStore } from './memory-store.ts';
import { EXPORTS } from './fake-data.ts';

const SITE = 'https://example.com/';

async function load(files: Record<string, string | Buffer>) {
  const store = new MemoryStore();
  for (const [name, body] of Object.entries(files)) await store.put(`imports/${name}`, body);
  const data = await importData(store, 'imports/', SITE);
  const sections = buildSections(data, SITE);
  return { data, sections, by: (id: string) => sections.find((s) => s.id === id)! };
}
const first = (s: Section) => s.rows.map((r) => r[0]);

test('numbers are read in the forms Google and Excel use', () => {
  const cases: [string, number | null][] = [['1,234', 1234], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['12,5%', 0.125], ['0.45', 0.45], ['£3.40', 3.4], ['1.234.567', 1234567], ['--', null], ['', null], [' --', null]];
  for (const [text, want] of cases) assert.equal(toNumber(text), want, text);
});

describe('all exports present', async () => {
  const { by, data, sections } = await load(EXPORTS);
  test('every file is recognised by its columns', () => {
    assert.deepEqual(data.files.filter((f) => f.use.startsWith('not used')), []);
    assert.equal(sections.filter((s) => s.skipped).length, 0);
  });
  test('seen often, clicked rarely', () => assert.deepEqual(first(by('data_few_clicks')), ['plumber leeds']));
  test('positions 8 to 20', () => assert.deepEqual(first(by('data_near_top')), ['boiler repair leeds', 'blocked drain, leeds']));
  test('pages losing traffic, using the comparison columns', () => {
    assert.deepEqual(by('data_losing_traffic').rows, [['https://example.com/boiler-repair', '1,200', '700', '-42%']]);
  });
  test('bounce rate is shown beside calls and forms, and never blamed', () => {
    const s = by('data_high_bounce');
    assert.deepEqual(s.rows[0], ['https://example.com/drains', '400', '85%', '12', '3', '15']);
    assert.match(s.note, /not evidence of why a page ranks poorly/);
  });
  test('traffic without leads', () => assert.deepEqual(first(by('data_no_leads')), ['https://example.com/boiler-repair']));
  test('paid searches that do not rank, added up across campaigns and without totals', () => {
    assert.deepEqual(by('data_paid_not_ranking').rows, [
      ['emergency plumber', '50', '210.5', '4', 'not in export'],
      ['boiler repair leeds', '20', '80', '1', '11.4'],
    ]);
  });
});

describe('missing or odd data', () => {
  test('nothing imported: every section is skipped with a reason, and nothing is called passed', async () => {
    const { sections } = await load({});
    assert.equal(sections.length, 6);
    for (const s of sections) {
      assert.ok(s.skipped);
      assert.deepEqual(s.findings.map((f) => f.status), ['not_checked']);
    }
    assert.match(sections.at(-1)!.skipped!, /No Google Ads search terms export was found/);
  });
  test('one period only', async () => {
    const { by } = await load({ 'Pages.csv': 'Top pages,Clicks,Impressions,CTR,Position\nhttps://example.com/,5,100,5%,3\n' });
    assert.match(by('data_losing_traffic').skipped!, /one period only/);
  });
  test('an older export with previous in its name, including a page that vanished', async () => {
    const head = 'Top pages,Clicks,Impressions,CTR,Position\n';
    const { by } = await load({ 'Pages.csv': `${head}https://example.com/a,90,900,10%,3\n`, 'previous-Pages.csv': `${head}https://example.com/a,100,900,11%,3\nhttps://example.com/b,40,400,10%,3\n` });
    assert.deepEqual(by('data_losing_traffic').rows, [['https://example.com/b', '40', '0', '-100%']]);
  });
  test('leads that are never tracked do not count as pages without leads', async () => {
    const { by } = await load({ 'ga.csv': 'Landing page,Sessions,Bounce rate,Key events\n/a,500,0.5,0\n/b,400,0.4,0\n' });
    assert.match(by('data_no_leads').skipped!, /not being tracked/);
  });
  test('calls and forms that are not separated are not shown as zero', async () => {
    const { by } = await load({ 'ga.csv': 'Landing page,Sessions,Engagement rate,Key events\n/a,500,0.2,7\n' });
    assert.deepEqual(by('data_high_bounce').rows, [['https://example.com/a', '500', '80%', 'not in file', 'not in file', '7']]);
  });
  test('a UTF-16 tab-separated Ads file', async () => {
    const text = '\uFEFFSearch terms report\nAll time\nSearch term\tClicks\tCost\nplumber\t5\t"1,000.50"\nTotal: Search terms\t5\t"1,000.50"\n';
    const { data } = await load({ 'ads.csv': Buffer.from(text, 'utf16le') });
    assert.deepEqual(data.ads, [{ search: 'plumber', clicks: 5, cost: 1000.5, conversions: null }]);
  });
  test('an unknown file is named', async () => {
    const { data } = await load({ 'notes.csv': 'a,b\n1,2\n' });
    assert.match(data.files[0]!.use, /not recognised/);
  });
});
