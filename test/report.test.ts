import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { problem } from '../src/checks/context.ts';
import { buildSections } from '../src/data/sections.ts';
import { buildRequest, estimate, rewrite, type Ask } from '../src/report/ai.ts';
import { freeReport, paidReport, type Report } from '../src/report/html.ts';
import { KNOWLEDGE } from '../src/report/knowledge.ts';
import { groupProblems, topActions } from '../src/report/problems.ts';
import { Redactor } from '../src/report/redact.ts';
import { approve } from '../src/report/report.ts';
import { rejectReason, type Claim } from '../src/report/validate.ts';
import type { Finding } from '../src/types.ts';
import { clientInput } from './fake-site.ts';

const SITE = 'https://smithplumbing.test/';
const FINDINGS: Finding[] = [
  problem('titles', `${SITE}drains`, 'medium', 'high', 'This page has no title.', 'No <title> text in the HTML'),
  problem('noindex', `${SITE}offers`, 'high', 'high', 'This page tells Google not to show it.', '<meta name="robots" content="noindex">'),
  problem('data_near_top', SITE, 'medium', 'medium', 'Just outside the top.', '"john brown boiler": average position 11, seen 640 times'),
  problem('contact_details', SITE, 'medium', 'medium', 'Numbers differ.', 'Structured data: 0113 496 0999. Visible: 0113 496 0100, joe@smithplumbing.test'),
];

function report(findings = FINDINGS, more: Partial<Report> = {}): Report {
  return {
    createdAt: '2026-01-05T10:00:00Z', scannedAt: '2026-01-05T10:00:00Z', approvedAt: null, site: SITE, pagesRead: 9,
    input: clientInput(SITE, { competitors: ['https://rival.test/'], observedRankings: [{ search: 'plumber leeds', position: 14, date: '2026-01-04' }] }),
    problems: groupProblems(findings), passed: [], notChecked: [],
    sections: buildSections({ queries: null, pages: null, visits: null, ads: null, files: [] }, SITE), ai: null, ...more,
  };
}

describe('claims', () => {
  const good: Claim = { ref: 'P1', title: 'Pages are hidden', explanation: 'A page asks Google to stay away.', likelyReason: 'This is a likely reason it does not show.', action: 'Remove the instruction from /offers.' };
  const facts = 'https://site.test/offers <meta name="robots" content="noindex"> 640';
  const reject = (change: Partial<Claim>, why: RegExp) => assert.match(rejectReason({ ...good, ...change }, facts) ?? 'accepted', why, JSON.stringify(change));

  test('that keep to the evidence are accepted', () => assert.equal(rejectReason(good, facts), null));
  test('without a finding are rejected', () => assert.match(rejectReason(good, null)!, /not a finding/));
  test('that promise results are rejected', () => {
    for (const action of ['We guarantee it.', 'Fix this and you will rank higher.', 'This will bring more customers.', 'You’ll get more calls.', 'Reach the first page of Google.', 'It should double your traffic.']) reject({ action }, /promises/);
  });
  test('that state a cause as certain are rejected', () => {
    for (const likelyReason of ['This may be the reason you do not rank.', 'This is why the site might be low.', 'It is likely the main cause.']) reject({ likelyReason }, /certain/);
    reject({ likelyReason: 'Google ignores it.' }, /only likely/);
  });
  test('with invented facts are rejected', () => {
    reject({ explanation: 'It affects 75 pages.' }, /number.*75/);
    reject({ action: 'Change /prices too.' }, /address.*\/prices/);
    reject({ explanation: 'The page says “Free quotes”.' }, /quotes/);
    reject({ explanation: 'You have few backlinks.' }, /not checked/);
  });
  test('that blame bounce rate for ranking are rejected', () => {
    reject({ explanation: 'A high bounce rate may lower your ranking.' }, /bounce/);
    assert.equal(rejectReason({ ...good, explanation: 'Bounce rate is not evidence of why a page ranks poorly.' }, facts), null);
  });
  test("the tool's own wording follows the same rules", () => {
    for (const [check, words] of Object.entries(KNOWLEDGE)) assert.equal(rejectReason({ ref: 'P1', ...words }, Object.values(words).join(' ')), null, check);
  });
});

describe('what is sent to the AI', () => {
  test('personal data and names are taken out', () => {
    const r = new Redactor(SITE, ['https://rival.test/'], ['Joe Smith']);
    const out = r.clean(`joe smith, joe@smithplumbing.test, +44 113 496 0100, 0113 496 0100, Dr Anna Brown, 12 Example Street, LS1 1AA, ${SITE}team/anna-brown, https://www.smithplumbing.test/book?name=Anna&tel=1 and https://rival.test/faq`);
    for (const secret of [/joe/i, /smith/i, /anna/i, /496/, /Example Street/, /LS1/, /rival\.test/]) assert.doesNotMatch(out, secret);
    assert.match(out, /https:\/\/client\.example\/team\/\[person\]/);
    assert.equal(r.restore('https://client.example/offers'), 'https://smithplumbing.test/offers');
  });
  test('Search Console, Analytics and Ads data is never included', () => {
    const { prompt } = buildRequest(report());
    assert.doesNotMatch(prompt, /john brown|640|smithplumbing|0113/);
    assert.match(prompt, /noindex/);
  });
  test('the cost is estimated first', () => {
    const e = estimate(buildRequest(report()));
    assert.ok(e.inputTokens > 300 && e.paidDollars > 0 && e.paidDollars < 0.1);
  });
});

describe('AI wording', () => {
  const say = (problems: unknown): Ask => async () => ({ text: JSON.stringify({ problems }), inputTokens: 1000, outputTokens: 500 });
  const words = { title: 'A page is hidden', explanation: 'The page https://client.example/offers asks not to be shown.', likelyReason: 'It is likely missing from Google.', action: 'Remove the instruction.' };

  test('is used where it passes, and the rest keeps its own wording', async () => {
    const before = report();
    const after = await rewrite(before, say([{ ref: 'P1', ...words }, { ref: 'P2', ...words, action: 'You will rank first.' }, { ref: 'P99', ...words }]));
    assert.equal(after.problems[0]!.explanation, 'The page https://smithplumbing.test/offers asks not to be shown.');
    assert.equal(after.problems[0]!.source, 'ai');
    assert.deepEqual(after.problems[1], before.problems[1]);
    assert.deepEqual(after.ai!.rejected.map((r) => r.ref).sort(), ['P2', 'P3', 'P99'].sort());
  });
  test('in the wrong form is refused as a whole', async () => {
    await assert.rejects(rewrite(report(), async () => ({ text: 'Sure!', inputTokens: 1, outputTokens: 1 })), /expected form/);
  });
});

describe('reports', () => {
  test('are DRAFT until approved, and wording that breaks a rule is not approved', () => {
    const draft = report();
    const done = approve(draft);
    for (const render of [freeReport, paidReport]) {
      assert.match(render(draft), /DRAFT/);
      assert.doesNotMatch(render(done), /DRAFT/);
    }
    draft.problems[0]!.action = 'We guarantee the first page.';
    assert.throws(() => approve(draft), /P1.*promises/s);
  });
  test('the free report always shows serious problems, even when another comes first', () => {
    const html = freeReport(report([problem('robots_txt', SITE, 'critical', 'high', 'Google is kept out.', 'Disallow: /'), ...FINDINGS]));
    assert.match(html, /Serious problems/);
    assert.match(html, /content=&#34;noindex&#34;/);
    assert.match(html, /No\. Something is keeping Google/);
  });
  test('text from websites cannot run as code', () => {
    const bad = problem('titles', SITE, 'medium', 'high', 'Bad title', '<script>alert(1)</script>');
    for (const html of [freeReport(report([bad])), paidReport(report([bad]))]) assert.doesNotMatch(html, /<script/);
  });
  test('nothing checked is not shown as open', () => {
    assert.match(freeReport(report([])), /could not be fully checked/);
  });
  test('the paid report starts with three different actions and holds every finding', () => {
    const r = report();
    assert.equal(new Set(topActions(r.problems).map((p) => p.check)).size, 3);
    const html = paidReport(r);
    assert.match(html, /Do these 3 first/);
    for (const p of r.problems) assert.ok(html.includes(`id="${p.ref}"`), p.ref);
  });
});
