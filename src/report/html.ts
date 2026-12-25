import { APP_NAME } from '../config.ts';
import { TITLES } from '../checks/index.ts';
import { plural } from '../checks/context.ts';
import type { Section } from '../data/sections.ts';
import type { ClientInput, Finding, Severity } from '../types.ts';
import { seriousProblems, topActions, type Problem } from './problems.ts';
import { STYLE } from './style.ts';

export interface Report {
  createdAt: string;
  scannedAt: string;
  /** null until you approve it. Until then both reports are marked DRAFT. */
  approvedAt: string | null;
  /** What the client may open after logging in, once the report is approved. */
  shared?: 'free' | 'paid' | null;
  /** Set for the made-up report on the public website. */
  example?: true;
  site: string;
  pagesRead: number;
  input: ClientInput;
  problems: Problem[];
  passed: Finding[];
  notChecked: Finding[];
  sections: Section[];
  ai: { model: string; cost: string; rejected: { ref: string; reason: string }[] } | null;
}

/** All text from websites, exports and AI goes through here, so none of it can act as code in the report. */
export const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SEVERITY: Record<Severity, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
const EFFORT = { small: 'Small', medium: 'Medium', large: 'Large' };
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const host = (url: string) => new URL(url).host.replace(/^www\./, '');
const COMPETITOR = /^competitor_/;

type State = 'open' | 'stop' | 'some' | 'unsure';

/** What Google meets on its way to showing a page, in order. */
const STEPS: { checks: string[]; name: string; open: string }[] = [
  { checks: ['status_codes'], name: 'The site answers', open: 'Pages load without errors' },
  { checks: ['robots_txt'], name: 'Google may come in', open: 'robots.txt does not keep it out' },
  { checks: ['noindex'], name: 'Pages may be shown', open: 'No page asks to be hidden' },
  { checks: ['canonical'], name: 'The right page counts', open: 'Pages name the right main version' },
];

export interface Step {
  state: State;
  /** The state in one or two words, so that colour is never the only sign. */
  word: string;
  name: string;
  text: string;
}
const WORD: Record<State, string> = { open: 'Open', stop: 'Blocked', some: 'Partly blocked', unsure: 'Not checked' };

export function route(r: Pick<Report, 'problems' | 'passed'>): Step[] {
  return STEPS.map(({ checks, name, open }): Omit<Step, 'word'> => {
    const mine = r.problems.filter((p) => checks.includes(p.check)).flatMap((p) => p.items);
    const critical = mine.find((i) => i.severity === 'critical');
    const high = mine.filter((i) => i.severity === 'high');
    if (critical) return { state: 'stop', name, text: critical.message };
    if (high.length) return { state: 'some', name, text: `Not for ${plural(new Set(high.map((i) => i.url)).size, 'page')}` };
    if (!mine.length && !r.passed.some((f) => checks.includes(f.check))) return { state: 'unsure', name, text: 'This could not be checked' };
    return { state: 'open', name, text: mine.length ? 'Works, with smaller points to tidy' : open };
  }).map((s) => ({ ...s, word: WORD[s.state] }));
}

export const routeHtml = (steps: Step[]): string =>
  `<ol class="route">${steps.map((s) => `<li class="${s.state === 'some' ? 'stop' : s.state}"><b>${s.word}</b>${esc(s.name)}<span>${esc(s.text)}</span></li>`).join('')}</ol>`;

export function verdict(steps: Step[]): string {
  const states = steps.map((s) => s.state);
  if (states.includes('stop')) return 'No. Something is keeping Google from showing the start page.';
  if (states.includes('unsure')) return 'This could not be fully checked. The steps below show what is known.';
  return states.includes('some') ? 'Yes, but some pages are being kept out.' : 'Yes. Google is able to reach the site and may show its pages.';
}

function findable(r: Report): string {
  const steps = route(r);
  return `<p class="verdict">${verdict(steps)}</p>
${routeHtml(steps)}
<p class="small soft">Being able to show a page is not the same as showing it. Only Search Console can confirm which pages Google has stored. Pages read for this report: ${r.pagesRead}.</p>`;
}

const evidence = (p: Problem, max = Infinity) =>
  `<ul class="evidence">${p.items.slice(0, max).map((i) => `<li>${esc(i.message)}<span>${esc(i.url)}</span><span>${esc(i.evidence)}</span></li>`).join('')}</ul>${
    p.items.length > max ? `<p class="small soft">And ${p.items.length - max} more.</p>` : ''}`;

const explained = (p: Problem, max?: number) => `<p>${esc(p.explanation)}</p>
<p><span class="label">Likely reason:</span> ${esc(p.likelyReason)}</p>
<p><span class="label">What to do:</span> ${esc(p.action)}</p>
<p class="label small">What was found</p>
${evidence(p, max)}`;

function speed(r: Report): string {
  const found = [...r.problems.filter((p) => p.check === 'mobile_speed').flatMap((p) => p.items), ...r.passed.filter((f) => f.check === 'mobile_speed')];
  const home = found.find((f) => f.url === r.site) ?? found[0];
  if (!home) {
    const why = r.notChecked.find((f) => f.check === 'mobile_speed')?.evidence ?? 'It was not measured.';
    return `<p class="big">Not checked</p><p>${esc(why)}</p>`;
  }
  const score = /score (\d+) of 100/.exec(home.evidence)?.[1];
  return `<p class="big">${score ? `${score} of 100` : ''}</p><p>${esc(home.message)}</p><p class="small soft">${esc(home.url)}: ${esc(home.evidence)}. Measured by Google PageSpeed Insights. Results differ a little each time.</p>`;
}

function ranking(r: Report): string {
  const seen = r.input.observedRankings[0];
  if (!seen) return '<p class="big">None entered</p><p>No search result was entered for this site.</p>';
  return `<p class="big">${seen.position === null ? 'Not seen' : `Position ${seen.position}`}</p><p>For the search “${esc(seen.search)}”.</p><p class="small soft">Looked up by hand on ${esc(day(seen.date))}. Results differ by place, device and person.</p>`;
}

function competitor(r: Report, url: string, max: number): string {
  const name = host(url);
  const mine = <T extends { url: string }>(items: T[]) => items.filter((i) => host(i.url) === name);
  const gaps = r.problems.filter((p) => COMPETITOR.test(p.check)).flatMap((p) => mine(p.items).map((i) => ({ ...i, title: TITLES[p.check] ?? p.check })));
  const unknown = mine(r.notChecked.filter((f) => COMPETITOR.test(f.check)));
  const fine = mine(r.passed.filter((f) => COMPETITOR.test(f.check)));
  let out = `<h3>${esc(name)}</h3>`;
  if (gaps.length) {
    out += `<p>These were found on the competitor's site and not on yours. They come from matching words, so treat them as leads to check.</p><table><thead><tr><th>Kind</th><th>What was seen</th></tr></thead><tbody>${
      gaps.slice(0, max).map((g) => `<tr><td>${esc(g.title)}</td><td>${esc(g.evidence)}<br><span class="soft">${esc(g.url)}</span></td></tr>`).join('')}</tbody></table>`;
    if (gaps.length > max) out += `<p class="small soft">And ${gaps.length - max} more.</p>`;
  } else if (fine.length) out += '<p>Nothing was found there that your site lacks.</p>';
  for (const f of unknown) out += `<p class="small soft">Not checked: ${esc(TITLES[f.check] ?? f.check)}. ${esc(f.evidence)}</p>`;
  return out;
}

const serious = (list: Problem[]) => list.map((p) => `<div class="serious"><h3>${SEVERITY[p.severity]}: ${esc(p.title)}</h3>${evidence(p, 5)}</div>`).join('');

function notCheckedTable(r: Report): string {
  const byCheck = Map.groupBy(r.notChecked.filter((f) => !COMPETITOR.test(f.check) && !f.check.startsWith('data_')), (f) => f.check);
  return `<table><thead><tr><th>What</th><th>Why</th></tr></thead><tbody>${[...byCheck].map(([check, all]) => `<tr><td>${esc(TITLES[check] ?? check)}</td><td>${all.slice(0, 5).map((f) => esc(f.evidence)).join('<br>')}${all.length > 5 ? `<br>And ${all.length - 5} more.` : ''}</td></tr>`).join('')}</tbody></table>`;
}

function page(r: Report, title: string, body: string): string {
  const draft = r.approvedAt === null;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${draft ? 'DRAFT: ' : ''}${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${draft ? '<div class="draft-mark" aria-hidden="true"><span>DRAFT</span></div>' : ''}
<main>
<div class="top"><span class="brand">${esc(APP_NAME)}</span><span>${esc(day(r.scannedAt))}</span></div>
${draft ? '<p class="draft-note">DRAFT. This report has not been approved and should not be sent.</p>' : ''}
${r.example ? '<p class="draft-note">Example. This business and everything found about it are made up.</p>' : ''}
${body}
<div class="foot"><p>This report lists likely reasons, based on what could be seen on ${esc(day(r.scannedAt))}. Many things decide where a site appears, and Google does not publish them all. No ranking, traffic or number of enquiries is promised.</p></div>
</main>
</body>
</html>
`;
}

export function freeReport(r: Report): string {
  const top = topActions(r.problems.filter((p) => !COMPETITOR.test(p.check)), 1)[0];
  const alarms = seriousProblems(r.problems).filter((p) => p.check !== top?.check);
  const others = r.problems.filter((p) => p !== top && !alarms.some((a) => a.check === p.check)).length;
  const rival = r.input.competitors[0];
  return page(r, `Google check for ${host(r.site)}`, `
<h1>Can Google find ${esc(host(r.site))}?</h1>
${findable(r)}
${alarms.length ? `<h2>Serious problems</h2>${serious(alarms)}` : ''}
${top ? `<h2>The first thing to fix: ${esc(top.title.charAt(0).toLowerCase() + top.title.slice(1))}</h2>${explained(top, 5)}` : '<h2>No problems were found</h2><p>The checks that could be made found nothing to fix.</p>'}
<div class="pair"><section><h2>Speed on a phone</h2>${speed(r)}</section><section><h2>One search result</h2>${ranking(r)}</section></div>
<h2>One competitor</h2>
${rival ? competitor(r, rival, 3) : '<p>No competitor was entered.</p>'}
${others > 0 ? `<h2>What else there is</h2><p>The scan found ${plural(others, 'other kind')} of problem. The full report shows each one with its evidence and a fix list in order.</p>` : ''}`);
}

export function paidReport(r: Report): string {
  const actions = topActions(r.problems);
  const count = (s: Severity) => r.problems.filter((p) => p.severity === s).length;
  const table = (s: Section) => `<h3>${esc(s.title)}</h3>${s.skipped ? `<p class="soft">Skipped. ${esc(s.skipped)}</p>`
    : `${s.rows.length ? `<table><thead><tr>${s.columns.map((c, i) => `<th${i ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${
      s.rows.map((row) => `<tr>${row.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>Nothing stood out.</p>'}<p class="small soft">${esc(s.note)}</p>`}`;
  const rankings = r.input.observedRankings;
  return page(r, `SEO report for ${host(r.site)}`, `
<h1>Why ${esc(host(r.site))} may not be ranking</h1>
${findable(r)}
<p>The scan found ${plural(r.problems.length, 'kind')} of problem: ${(['critical', 'high', 'medium', 'low'] as const).map((s) => `${count(s)} ${s}`).join(', ')}.</p>
<h2>Do these ${actions.length === 1 ? 'first' : `${actions.length} first`}</h2>
${actions.length ? `<ol class="actions">${actions.map((p) => `<li><div><h3>${esc(p.title)}</h3><p>${esc(p.action)}</p></div></li>`).join('')}</ol>` : '<p>Nothing to fix was found.</p>'}
<section class="next-page"><h2>Fix list, in order</h2>
<p>Most serious first, then the most certain. The number leads to the evidence below.</p>
<table><thead><tr><th>No.</th><th>What to do</th><th>Severity</th><th>Certainty</th><th>Work</th><th class="num">Places</th></tr></thead><tbody>${
  r.problems.map((p) => `<tr><td class="keep"><a href="#${p.ref}">${p.ref}</a></td><td><span class="label">${esc(p.title)}</span><br>${esc(p.action)}</td><td class="keep">${SEVERITY[p.severity]}</td><td class="keep">${SEVERITY[p.confidence]}</td><td class="keep">${EFFORT[p.effort]}</td><td class="num">${p.items.length}</td></tr>`).join('')}</tbody></table></section>
<section class="next-page"><h2>The evidence</h2>
${r.problems.filter((p) => !p.check.startsWith('data_')).map((p) => `<div class="problem" id="${p.ref}"><h3>${p.ref}. ${esc(p.title)}</h3><p class="small soft">${SEVERITY[p.severity]} severity, ${p.confidence} certainty</p>${explained(p)}</div>`).join('')}</section>
<section class="next-page"><h2>Visits, calls and searches</h2>
${rankings.length ? `<h3>Search results looked up by hand</h3><table><thead><tr><th>Search</th><th class="num">Position</th><th class="num">Date</th></tr></thead><tbody>${rankings.map((k) => `<tr><td>${esc(k.search)}</td><td class="num">${k.position ?? 'Not seen'}</td><td class="num">${esc(day(k.date))}</td></tr>`).join('')}</tbody></table>` : ''}
${r.sections.map(table).join('')}
${r.problems.filter((p) => p.check.startsWith('data_')).map((p) => `<div class="problem" id="${p.ref}"><h3>${p.ref}. ${esc(p.title)}</h3><p>${esc(p.explanation)}</p><p><span class="label">Likely reason:</span> ${esc(p.likelyReason)}</p><p><span class="label">What to do:</span> ${esc(p.action)}</p></div>`).join('')}</section>
<section><h2>Competitors</h2>
${r.input.competitors.length ? r.input.competitors.map((c) => competitor(r, c, Infinity)).join('') : '<p>No competitors were entered.</p>'}</section>
<section><h2>What could not be checked</h2>${notCheckedTable(r)}</section>
<section><h2>What is in order</h2>${r.passed.length ? `<table><tbody>${r.passed.filter((f) => !COMPETITOR.test(f.check)).map((f) => `<tr><td>${esc(TITLES[f.check] ?? f.check)}</td><td>${esc(f.message)}</td></tr>`).join('')}</tbody></table>` : '<p>No check came back clean.</p>'}</section>`);
}
