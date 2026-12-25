import { TITLES } from '../checks/index.ts';
import { plural } from '../checks/context.ts';
import type { ClientData } from '../data/import.ts';
import type { Section } from '../data/sections.ts';
import type { Job } from '../job.ts';
import type { ScanFile, ScannedPage } from '../output.ts';
import { esc, route, verdict, type Report, type Step } from '../report/html.ts';
import { topActions, type Problem } from '../report/problems.ts';
import { AREAS, areaOf, blockedPages, countBySeverity, hiddenReason, SEVERITIES, speedScores, total, type Area, type Summary } from '../summary.ts';
import type { ClientInput, Finding } from '../types.ts';
import { columns, dumbbells, legend, meter, num, scatter, SEVERITY, severityBar, severityLegend, severityText, tip } from './charts.ts';
import { host, note, stampDate, when } from './views.ts';

export const pathOf = (url: string) => (URL.canParse(url) ? decodeSafe(new URL(url).pathname + new URL(url).search) : url);
const decodeSafe = (text: string) => {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
};
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const card = (title: string, sub: string, body: string, cls = '') => `<section class="card ${cls}"><header><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</header>${body}</section>`;
/** A number that matters, or a plain "Not checked" with the way to get it. */
export const tile = (label: string, value: string | null, below: string, more = '') =>
  `<div class="tile"><span>${label}</span><b${value === null ? ' class="none"' : ''}>${value ?? 'Not checked'}</b>${more}<small>${below}</small></div>`;

const STEP_CHECKS = ['status_codes', 'robots_txt', 'noindex', 'canonical'];
const routeFilter = (steps: Step[]) => `<ol class="route">${steps.map((s, i) => {
  const inner = `<b>${s.word}</b><span class="name">${esc(s.name)}</span><span>${esc(s.text)}</span>`;
  return `<li class="${s.state === 'some' ? 'stop' : s.state}">${s.state === 'stop' || s.state === 'some' ? `<a href="#problems" data-filter="check" data-value="${STEP_CHECKS[i]}">${inner}</a>` : inner}</li>`;
}).join('')}</ol>`;

function change(now: number, before: number | undefined): string {
  if (before === undefined) return 'First scan';
  if (now === before) return 'Same as the scan before';
  return `<span class="${now < before ? 'better' : 'worse'}">${Math.abs(now - before)} ${now < before ? 'fewer' : 'more'}</span> than the scan before`;
}

export function overviewPage(id: string, scan: ScanFile, report: Report, past: Summary[], data: ClientData, next: number | null): string {
  const steps = route(report);
  const { coverage } = scan;
  const now = past.at(-1)!;
  const before = past.at(-2);
  const serious = now.counts.critical + now.counts.high;
  const at = `/clients/${id}`;

  const clicks = data.queries?.reduce((n, q) => n + q.clicks, 0) ?? data.pages?.reduce((n, p) => n + p.clicks, 0) ?? null;
  const tiles = `<div class="tiles">
${tile('Serious findings in the scan', num(serious), change(serious, before && before.counts.critical + before.counts.high))}
${tile('Pages Google may show', `${now.pagesShown}<em> of ${plural(coverage.pagesRead, 'page')}</em>`, `<a href="${at}/pages#show=hidden">See what is held back</a>`)}
${tile('Mobile speed, start page', now.speed === null ? null : `${now.speed}<em> of 100</em>`, now.speed === null ? esc(scan.findings.find((f) => f.check === 'mobile_speed')?.evidence.slice(0, 90) ?? 'Google gave no score') : 'One lab test by Google. 90 and up is good', now.speed === null ? '' : meter(now.speed))}
${tile('Clicks from Google', clicks === null ? null : num(clicks), clicks === null ? `<a href="${at}/data">Add a Search Console export</a>` : `<a href="${at}/data">In your Search Console export</a>`)}
</div>`;

  const trend = card('Findings per scan', past.length > 1 ? 'Only what the scan itself found, without Google data. Choose an earlier scan to compare it.' : 'One scan so far. Scan again after a change and the trend starts here.',
    columns('Findings per scan', past.map((s) => ({
      label: day(s.date), value: String(total(s.counts)), href: s === now ? '#problems' : `${at}/compare?from=${s.scan}&to=${now.scan}`,
      tip: [plural(total(s.counts), 'finding'), when(s.date), ...SEVERITIES.filter((x) => s.counts[x]).map((x) => `${s.counts[x]} ${SEVERITY[x].toLowerCase()}`), ...(s.partial ? ['Part of the site was read'] : [])],
      parts: [...SEVERITIES].reverse().map((x) => ({ cls: `s-${x}`, value: s.counts[x] })),
    }))) + severityLegend);

  const items = report.problems.flatMap((p) => p.items.map((i) => ({ ...i, check: p.check })));
  const byArea = Map.groupBy(items, (i) => areaOf(i.check));
  const most = Math.max(...[...byArea.values()].map((v) => v.length), 1);
  const open = (area: Area) => {
    const states = [...report.passed.map((f) => ['passed', f.check] as const), ...report.notChecked.map((f) => ['not', f.check] as const)].filter(([, c]) => areaOf(c) === area).map(([s]) => s);
    return states.includes('passed') ? 'Nothing found' : 'Not checked';
  };
  const areas = card('Where the findings are', 'Choose an area to see only its findings.',
    `<ul class="bars">${(Object.keys(AREAS) as Area[]).map((a) => {
      const mine = byArea.get(a) ?? [];
      const counts = countBySeverity(mine);
      return `<li>${mine.length ? `<a href="#problems" data-filter="area" data-value="${a}"${tip(plural(mine.length, 'finding'), AREAS[a], severityText(counts))}><span class="name">${AREAS[a]}</span><span class="track">${severityBar(counts, most)}</span><span class="num">${mine.length}</span></a>` : `<div><span class="name">${AREAS[a]}</span><span class="soft">${open(a)}</span></div>`}</li>`;
    }).join('')}</ul>`);

  return `${coverage.stoppedEarly ? note([`The scan ended early: ${coverage.stoppedEarly}`]) : ''}
<section class="card way"><header><h2>Can Google find the site?</h2><p class="verdict">${verdict(steps)}</p></header>${routeFilter(steps)}</section>
${tiles}
<div class="split-2">${trend}${areas}</div>
${plan(report.problems)}
${searches(report.input, data, scan, at)}
${explorer(id, scan, report)}
<p class="soft small foot">Scanned ${esc(when(scan.startedAt))}. ${plural(coverage.pagesRead, 'page')} read${coverage.knownPagesNotVisited.length ? `, ${coverage.knownPagesNotVisited.length} more not visited` : ''}. ${next === null ? `<a href="${at}/details">Turn on scans that start by themselves</a>.` : `Next scan by itself: ${nextText(next).toLowerCase() === 'due now' ? 'due now' : nextText(next)}.`} Download the findings as <a href="${at}/export/findings.csv">CSV</a> or <a href="${at}/export/findings.json">JSON</a>.</p>`;
}

const EFFORTS = [['small', 'Small job'], ['medium', 'Medium job'], ['large', 'Large job']] as const;

/** Problems by how serious they are and how much work they usually take. */
function plan(problems: Problem[]): string {
  if (!problems.length) return card('What to do first', '', '<p>The checks that could be made found nothing to fix.</p>');
  const first = new Map(topActions(problems).map((p, i) => [p.ref, i + 1]));
  const cell = (p: Problem) => `<a class="job" href="#${p.ref}" data-open="${p.ref}">${first.has(p.ref) ? `<b>${first.get(p.ref)}</b>` : ''}<span>${esc(p.title)}</span></a>`;
  return card('What to do first', 'Most serious at the top, least work on the left. Start with 1, 2 and 3. The size of a job is a typical estimate.',
    `<div class="matrix"><div class="top"></div>${EFFORTS.map(([, name]) => `<div class="top">${name}</div>`).join('')}${SEVERITIES.filter((s) => problems.some((p) => p.severity === s)).map((s) =>
      `<div class="side"><i class="s-${s}"></i>${SEVERITY[s]}</div>${EFFORTS.map(([e, name]) => `<div class="cell" data-name="${name}">${problems.filter((p) => p.severity === s && p.effort === e).map(cell).join('')}</div>`).join('')}`).join('')}</div>`);
}

/** Each search the client cares about, with what is known about it. */
function searches(input: ClientInput, data: ClientData, scan: ScanFile, at: string): string {
  const names = [...new Set([...input.targetSearches, ...input.observedRankings.map((r) => r.search)].map((s) => s.toLowerCase()))];
  if (!names.length) return card('Searches that matter', '', `<p>No searches were entered yet.</p><a class="button plain" href="${at}/details">Add searches</a>`);
  const known = new Map((data.queries ?? []).map((q) => [q.key.toLowerCase(), q]));
  const gaps = scan.findings.filter((f) => f.check === 'target_searches' && f.status === 'problem');
  const targets = new Set(input.targetSearches.map((s) => s.toLowerCase()));
  const rows = names.map((name) => {
    const seen = input.observedRankings.filter((r) => r.search.toLowerCase() === name).sort((a, b) => b.date.localeCompare(a.date));
    const [last, older] = seen;
    const google = known.get(name);
    const gap = gaps.find((f) => f.message.toLowerCase().includes(`"${name}"`));
    const page = !targets.has(name) ? 'Not checked' : gap ? (/^No page/.test(gap.message) ? 'None' : 'Only in the text') : 'Found';
    const saw = !last ? 'Not entered' : `${last.position ?? 'Not there'}${older ? ` <small>was ${older.position ?? 'not there'}</small>` : ''}`;
    return `<tr><td>${esc(name)}</td><td${last ? tip(last.position === null ? 'Not seen' : `Position ${last.position}`, `You looked on ${last.date}`) : ''}>${saw}</td><td>${google ? num(google.position) : data.queries ? 'Not in export' : 'Not checked'}</td><td class="${page === 'None' ? 'bad' : ''}">${page}</td></tr>`;
  });
  return card('Searches that matter', 'Positions you saw yourself, and the average from Search Console.',
    `<div class="scroll"><table data-sort><thead><tr><th>Search</th><th>You saw</th><th>Average</th><th>Page for it</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="small"><a href="${at}/details">Enter new positions</a></p>`);
}

/** Every finding, with filters. Without the script the whole list simply shows. */
function explorer(id: string, scan: ScanFile, report: Report): string {
  const known = new Set(scan.pages.map((p) => p.url));
  const link = (url: string) => (known.has(url) ? `<a href="/clients/${id}/pages#page=${esc(encodeURIComponent(url))}">${esc(pathOf(url))}</a>` : esc(url));
  const all = report.problems.flatMap((p) => p.items);
  const counts = countBySeverity(all);
  const areas = [...new Set(report.problems.map((p) => areaOf(p.check)))];
  const chips = SEVERITIES.filter((s) => counts[s]).map((s) => `<button type="button" class="chip" data-toggle="severity" data-value="${s}" aria-pressed="false"><i class="s-${s}"></i>${SEVERITY[s]} <b>${counts[s]}</b></button>`).join('');

  const fixable = FIXABLE;
  const problems = report.problems.map((p) => `<details class="group" id="${p.ref}" data-group data-area="${areaOf(p.check)}" data-check="${p.check}">
<summary><span class="sev"><i class="s-${p.severity}"></i>${SEVERITY[p.severity]}</span><span class="title"><b>${esc(p.title)}</b><small>${AREAS[areaOf(p.check)]}</small></span><span class="count" data-count>${plural(p.items.length, 'finding')}</span></summary>
<div class="body"><div class="why"><div><h3>What it means</h3><p>${esc(p.explanation)}</p></div><div><h3>Likely reason it matters</h3><p>${esc(p.likelyReason)}</p></div><div><h3>What to do</h3><p>${esc(p.action)}</p>${fixable.has(p.check) ? `<a href="/clients/${id}/fixes">See if ${p.items.length === 1 ? 'it' : 'these'} can be fixed for you</a>` : ''}</div></div>
<div class="scroll"><table class="evidence"><thead><tr><th>Seen on</th><th>Evidence</th><th>Severity</th><th>How sure</th></tr></thead><tbody>${p.items.map((i) => `<tr data-item data-severity="${i.severity}"><td>${link(i.url)}</td><td>${esc(i.message)}<small>${esc(i.evidence)}</small></td><td><span class="sev"><i class="s-${i.severity}"></i>${SEVERITY[i.severity]}</span></td><td>${SEVERITY[i.confidence]}</td></tr>`).join('')}</tbody></table></div></div></details>`).join('');

  const others = (list: Finding[], word: string) => [...Map.groupBy(list, (f) => f.check)].map(([check, mine]) => `<details class="group" data-group data-area="${areaOf(check)}" data-check="${check}">
<summary><span class="sev">${word}</span><span class="title"><b>${esc(TITLES[check] ?? mine[0]!.message)}</b><small>${AREAS[areaOf(check)]}</small></span><span></span></summary><div class="body"><ul class="found">${mine.map((f) => `<li data-item>${esc(word === 'In order' ? f.message : f.evidence)}<span>${word === 'In order' ? esc(f.evidence) : esc(f.url)}</span></li>`).join('')}</ul></div></details>`).join('');

  const panel = (key: string, title: string, intro: string, body: string, empty: string) => `<div data-panel="${key}"><h3 class="panel-title">${title}</h3>${intro ? `<p class="soft">${intro}</p>` : ''}${body ? `<div class="list">${body}</div>` : `<p>${empty}</p>`}</div>`;
  return `<section class="card explorer" id="problems" data-explorer><header><h2>All findings</h2></header>
<div class="tools" hidden><div class="seg" role="group" aria-label="Kind">${[['problem', 'Problems', all.length], ['not', 'Not checked', new Set(report.notChecked.map((f) => f.check)).size], ['passed', 'In order', new Set(report.passed.map((f) => f.check)).size]].map(([k, n, c], i) => `<button type="button" data-kind="${k}" aria-pressed="${i === 0}">${n} <b>${c}</b></button>`).join('')}</div>
<input type="search" placeholder="Search findings and pages" aria-label="Search findings and pages" data-search>
<select aria-label="Area" data-select="area"><option value="">All areas</option>${areas.map((a) => `<option value="${a}">${AREAS[a]}</option>`).join('')}</select>
<div class="chips">${chips}</div><button type="button" class="link" data-clear hidden>Clear filters</button></div>
<p class="soft small" data-result role="status"></p>
${panel('problem', 'Problems', '', problems, 'The checks that could be made found nothing to fix.')}
${panel('not', 'Not checked', 'These are open questions, not good news.', others(report.notChecked, 'Not checked'), 'Everything was checked.')}
${panel('passed', 'In order', '', others(report.passed, 'In order'), 'No check came back clean.')}
<p class="nothing" data-nothing hidden>Nothing matches these filters.</p></section>`;
}

/** Checks that the Fixes page can work on. */
const FIXABLE = new Set(['titles', 'descriptions', 'headings', 'canonical', 'sitemap', 'robots_txt', 'noindex', 'image_alt', 'broken_links', 'structured_data']);

export function pagesPage(id: string, scan: ScanFile, report: Report): string {
  const blocked = blockedPages(scan);
  const items = Map.groupBy(report.problems.flatMap((p) => p.items.map((i) => ({ ...i, title: p.title, ref: p.ref }))), (i) => i.url);
  const speeds = new Map(speedScores(scan).map((s) => [s.url, s]));
  const same = (value: string | null, of: (p: ScannedPage) => string | null) => (value ? scan.pages.filter((p) => p.words !== null && of(p)?.toLowerCase() === value.toLowerCase()).length - 1 : 0);
  const rows = scan.pages.map((p) => {
    const hidden = hiddenReason(p, blocked);
    const mine = items.get(p.url) ?? [];
    const read = p.words !== null;
    const titles = same(p.title, (x) => x.title);
    const descriptions = same(p.description, (x) => x.description);
    const text = read && (!p.title || !p.description || titles > 0 || descriptions > 0 || !p.h1.length);
    return { p, hidden, mine, read, titles, descriptions, text, flags: [hidden ? 'hidden' : 'shown', ...(mine.length ? ['problems'] : []), ...(text ? ['text'] : []), ...(read && !p.inSitemap && !hidden ? ['unlisted'] : [])] };
  });
  const count = (flag: string) => rows.filter((r) => r.flags.includes(flag)).length;
  const pick = (flag: string, label: string, below: string) => `<button type="button" class="tile" data-show="${flag}" aria-pressed="false"><span>${label}</span><b>${count(flag)}</b><small>${below}</small></button>`;

  const body = rows.map(({ p, hidden, mine, read, titles, descriptions, flags }, i) => {
    const speed = speeds.get(p.url);
    const fact = (name: string, value: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    return `<tbody data-page="${esc(p.url)}" data-flags="${flags.join(' ')}"><tr><td><button type="button" class="expand" aria-expanded="true" aria-controls="page-${i}">${esc(pathOf(p.url))}</button><small>${esc(p.title ?? (read ? 'No title' : ''))}</small></td>
<td>${hidden ? `<span class="bad">No</span><small>${esc(hidden)}</small>` : 'Yes'}</td><td class="num">${p.status ?? 'None'}</td><td class="num">${p.words === null ? '' : num(p.words)}</td><td>${read ? (p.inSitemap ? 'Yes' : 'No') : ''}</td><td class="num" data-value="${mine.length}">${mine.length ? `<span class="with-bar">${severityBar(countBySeverity(mine))}${mine.length}</span>` : '0'}</td></tr>
<tr class="more" id="page-${i}"><td colspan="6"><div class="detail"><div>${read ? `<h3>How it may look in Google</h3><div class="snippet"><cite>${esc(host(p.url) + pathOf(p.url))}</cite><b>${esc(p.title ?? 'No title. Google makes one up')}</b><p>${esc(p.description ?? 'No description. Google picks some text from the page.')}</p></div><p class="soft small">Google can choose other words.</p>` : `<h3>Not read</h3><p>${esc(hidden ?? '')}</p>`}
<p><a href="${esc(p.url)}" target="_blank" rel="noreferrer">Open the page</a></p></div>
<div><h3>Facts</h3><dl>${read ? fact('Title', p.title ? `${[...p.title].length} characters${titles ? `, shared with ${plural(titles, 'other page')}` : ''}` : 'Missing') + fact('Description', p.description ? `${[...p.description].length} characters${descriptions ? `, shared with ${plural(descriptions, 'other page')}` : ''}` : 'Missing') + fact('Main heading', p.h1.length ? esc(p.h1.join(' / ')) : 'Missing') + fact('Main version', p.canonicals.length ? esc(p.canonicals.map(pathOf).join(', ')) : 'Not named') : ''}${fact('Mobile speed', speed ? `${speed.score} of 100${speed.details ? `<small>${esc(speed.details)}</small>` : ''}` : 'Not checked')}</dl></div>
<div><h3>${p.url === scan.coverage.site ? 'Findings on this page and the site as a whole' : 'Findings on this page'}</h3>${mine.length ? `<ul class="found">${mine.map((m) => `<li><span class="sev"><i class="s-${m.severity}"></i>${SEVERITY[m.severity]}</span> <a href="/clients/${id}#open=${m.ref}">${esc(m.title)}</a><span>${esc(m.evidence)}</span></li>`).join('')}</ul>` : '<p class="soft">None filed under this address.</p>'}</div></div></td></tr></tbody>`;
  }).join('');

  const { coverage } = scan;
  const extra = (title: string, list: string[]) => (list.length ? `<details class="card fold"><summary>${title} (${list.length})</summary><ul class="found">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '');
  return `<div data-pages><div class="tiles pick">${pick('shown', 'Google may show', 'Nothing on the page stops it')}${pick('hidden', 'Held back', 'Errors, noindex, robots.txt or another main version')}${pick('problems', 'With findings', 'At least one finding on the page')}${pick('text', 'Titles and texts', 'Something is missing or shared')}${pick('unlisted', 'Not in the sitemap', 'Google may still find them by links')}</div>
<section class="card"><div class="tools" hidden><input type="search" placeholder="Search address or title" aria-label="Search address or title" data-search><button type="button" class="link" data-clear hidden>Clear filters</button><p class="soft small" data-result role="status"></p></div>
<div class="scroll"><table class="pages" data-sort><thead><tr><th>Page</th><th>May Google show it?</th><th class="num">Answer</th><th class="num">Words</th><th>In sitemap</th><th class="num">Findings</th></tr></thead>${body}</table></div><p class="nothing" data-nothing hidden>No page matches.</p></section>
${extra('Known but not visited', coverage.knownPagesNotVisited)}${extra('Redirects', coverage.redirects.map((r) => `${pathOf(r.from)} → ${r.hops.map((h) => `${pathOf(h.to)} (${h.status})`).join(' → ')}`))}</div>`;
}

const GAPS = [['competitor_services', 'Services'], ['competitor_locations', 'Places'], ['competitor_content', 'Kinds of page']] as const;

export function competitorsPage(id: string, scan: ScanFile): string {
  const { competitors } = scan.input;
  if (!competitors.length) return card('No competitors yet', '', `<p>Enter up to three competitor websites, then scan again. Their public pages are compared with the client’s.</p><a class="button main" href="/clients/${id}/details">Add competitors</a>`);
  const mine = (url: string) => scan.findings.filter((f) => f.check.startsWith('competitor_') && URL.canParse(f.url) && host(f.url) === host(url));
  const name = (f: Finding) => /^Competitor: "(.+?)"\./.exec(f.evidence)?.[1] ?? /has (.+?) and none/.exec(f.message)?.[1] ?? f.message;
  const matrix = `<div class="scroll"><table data-sort><thead><tr><th>Competitor</th>${GAPS.map(([, n]) => `<th class="num">${n}</th>`).join('')}</tr></thead><tbody>${competitors.map((url) => {
    const all = mine(url);
    return `<tr><td><b>${esc(host(url))}</b></td>${GAPS.map(([check]) => {
      const here = all.filter((f) => f.check === check);
      const gaps = here.filter((f) => f.status === 'problem').length;
      return `<td class="num" data-value="${gaps}">${gaps || (here.some((f) => f.status === 'passed') ? '0' : '<span class="soft">Not checked</span>')}</td>`;
    }).join('')}</tr>`;
  }).join('')}</tbody></table></div>`;
  const list = competitors.flatMap((url) => mine(url).filter((f) => f.status === 'problem').map((f) => ({ f, who: host(url) })));
  return `${card('What they show that this site does not', 'Found by matching words on public pages. Treat each one as a question for the client, not as a fault.', matrix)}
<section class="card explorer" data-explorer><header><h2>Every gap</h2></header><div class="tools" hidden><div class="chips">${GAPS.filter(([c]) => list.some((l) => l.f.check === c)).map(([c, n]) => `<button type="button" class="chip" data-toggle="check" data-value="${c}" aria-pressed="false">${n} <b>${list.filter((l) => l.f.check === c).length}</b></button>`).join('')}</div>
<select aria-label="Competitor" data-select="who"><option value="">All competitors</option>${[...new Set(list.map((l) => l.who))].map((w) => `<option>${esc(w)}</option>`).join('')}</select><input type="search" placeholder="Search gaps" aria-label="Search gaps" data-search><button type="button" class="link" data-clear hidden>Clear filters</button></div>
<p class="soft small" data-result role="status"></p>${list.length ? `<div class="scroll"><table data-sort><thead><tr><th>They have</th><th>Kind</th><th>Seen on</th><th>How sure</th></tr></thead><tbody>${list.map(({ f, who }) => `<tr data-item data-check="${f.check}" data-who="${esc(who)}"><td><b>${esc(name(f))}</b></td><td>${GAPS.find(([c]) => c === f.check)![1]}</td><td><a href="${esc(f.url)}" target="_blank" rel="noreferrer">${esc(who + pathOf(f.url))}</a></td><td>${SEVERITY[f.confidence!]}</td></tr>`).join('')}</tbody></table></div>` : '<p>No gap was found.</p>'}<p class="nothing" data-nothing hidden>Nothing matches these filters.</p></section>`;
}

const BANDS: [string, number, number][] = [['1 to 3', 0, 3.5], ['4 to 10', 3.5, 10.5], ['11 to 20', 10.5, 20.5], ['21 and lower', 20.5, Infinity]];
const DOTS = 150;

/** Charts made from the uploaded files. Leaves out each one that has no data. */
export function dataCharts(data: ClientData, sections: Section[]): string {
  const { queries, pages } = data;
  const out: string[] = [];
  if (queries?.length) {
    const views = queries.reduce((n, q) => n + q.impressions, 0);
    const clicks = queries.reduce((n, q) => n + q.clicks, 0);
    const position = views ? queries.reduce((n, q) => n + q.position * q.impressions, 0) / views : null;
    out.push(`<div class="tiles">${tile('Clicks', num(clicks), 'From the searches in this export')}${tile('Views in Google', num(views), 'Times the site was in the results')}${tile('Click rate', views ? `${((clicks / views) * 100).toFixed(1)}%` : null, 'Clicks for each hundred views')}${tile('Average position', position === null ? null : num(position), 'Searches with more views count more')}</div>`);
    const placed = queries.filter((q) => q.position > 0 && q.impressions > 0).sort((a, b) => b.impressions - a.impressions);
    const near = (q: { position: number }) => q.position >= 8 && q.position <= 20;
    const chart = placed.length ? card('Every search by position and views', `Position 1 is on the left. The marked part is positions 8 to 20, often the best place to start.${placed.length > DOTS ? ` Shows the ${DOTS} searches with the most views.` : ''}`,
      `${scatter('Searches by position and views', placed.slice(0, DOTS).map((q) => ({ x: q.position, y: q.impressions, strong: near(q), tip: [`Position ${num(q.position)}`, q.key, `${num(q.impressions)} views, ${num(q.clicks)} clicks`] })), 50)}${legend([['d-strong', 'Positions 8 to 20'], ['d-plain', 'Other positions']])}<p class="soft small">Across: average position. Up: views, each line ten times the one below.</p>`) : '';
    const bands = card('Searches by position', 'How many searches land in each part of the results.', columns('Searches by position', BANDS.map(([label, from, to]) => {
      const mine = placed.filter((q) => q.position >= from && q.position < to);
      return { label, value: String(mine.length), tip: [`${mine.length} ${mine.length === 1 ? 'search' : 'searches'}`, `Position ${label}`, `${num(mine.reduce((n, q) => n + q.clicks, 0))} clicks`], parts: [{ cls: 'one', value: mine.length }] };
    })));
    out.push(`<div class="split-2 wide-left">${chart}${bands}</div>`);
  }
  const moved = (pages ?? []).filter((p) => p.previousClicks !== null && p.previousClicks + p.clicks > 0).sort((a, b) => Math.abs(b.clicks - b.previousClicks!) - Math.abs(a.clicks - a.previousClicks!)).slice(0, 8);
  if (moved.length) out.push(card('Pages that changed most', 'Clicks from Google in the earlier period and now. The time of year can explain a change.', dumbbells(moved.map((p) => ({ name: pathOf(p.key), before: p.previousClicks!, after: p.clicks }))) + legend([['d-plain', 'Earlier period'], ['d-strong', 'Now']])));
  if (sections.some((s) => !s.skipped)) {
    out.push(`<nav class="jump" aria-label="Sections">${sections.map((s) => `<a href="#${s.id}"><b>${s.skipped ? 'Skipped' : s.rows.length}</b>${esc(s.title)}</a>`).join('')}</nav>`);
  }
  return out.join('');
}

/** Hosting looks for due scans once a day at most, so only the day is named. */
export const nextText = (next: number | null) => (next === null ? '<span class="soft">When you ask</span>' : next <= Date.now() ? 'Due now' : esc(day(new Date(next).toISOString())));

export interface ClientRow {
  id: string;
  input: ClientInput;
  job: Job | null;
  /** When the next scheduled scan is due. */
  next: number | null;
  past: Summary[];
}

const WORDS: Record<Step['state'], string> = { open: 'Open', stop: 'Blocked', some: 'Partly blocked', unsure: 'Not checked' };
const inShort = (s: Summary) => (s.steps.includes('stop') ? 'No' : s.steps.includes('unsure') ? 'Not fully checked' : s.steps.includes('some') ? 'Partly' : 'Yes');

export function clientsPage(rows: ClientRow[]): string {
  const latest = rows.flatMap((r) => r.past.at(-1) ?? []);
  const serious = (s: Summary) => s.counts.critical + s.counts.high;
  const most = Math.max(...latest.map((s) => total(s.counts)), 1);
  const names = ['The site answers', 'Google may come in', 'Pages may be shown', 'The right page counts'];
  return `<div class="tiles">${tile('Clients', String(rows.length), `${latest.length} scanned`)}${tile('Google can find', latest.length ? `${latest.filter((s) => inShort(s) === 'Yes').length}<em> of ${latest.length}</em>` : null, 'With every step open')}${tile('Serious findings', latest.length ? num(latest.reduce((n, s) => n + serious(s), 0)) : null, 'Critical and high, in the latest scans')}${tile('Fast on phones', latest.some((s) => s.speed !== null) ? `${latest.filter((s) => (s.speed ?? 0) >= 90).length}<em> of ${latest.filter((s) => s.speed !== null).length} tested</em>` : null, 'Start page scores 90 or more')}</div>
<section class="card" data-explorer><div class="tools" hidden><input type="search" placeholder="Search clients" aria-label="Search clients" data-search><button type="button" class="link" data-clear hidden>Clear filters</button><p class="soft small" data-result role="status"></p></div>
<div class="scroll"><table class="clients" data-sort><thead><tr><th>Site</th><th>Can Google find it?</th><th>Findings</th><th>Since last scan</th><th>Mobile speed</th><th>Last scan</th><th>Next scan</th></tr></thead><tbody>${rows.map((r) => {
    const s = r.past.at(-1);
    const old = r.past.at(-2);
    const diff = s && old ? total(s.counts) - total(old.counts) : null;
    return `<tr data-item><td><a href="/clients/${r.id}">${esc(host(r.input.siteUrl))}</a><small>${esc(r.input.businessType)}, ${esc(r.input.city)}</small></td>
<td>${s ? `<span class="pips" tabindex="0" role="img" aria-label="${s.steps.map((x, i) => `${names[i]}: ${WORDS[x]}`).join(', ')}"${tip(inShort(s), ...s.steps.map((x, i) => `${names[i]}: ${WORDS[x]}`))}>${s.steps.map((x) => `<i class="${x}"></i>`).join('')}</span>${inShort(s)}` : ''}</td>
<td data-value="${s ? serious(s) * 1000 + total(s.counts) : -1}">${s ? `<span class="with-bar"${tip(plural(total(s.counts), 'finding'), severityText(s.counts))}><span class="track">${severityBar(s.counts, most)}</span>${total(s.counts)}</span>` : ''}</td>
<td data-value="${diff ?? 0}">${diff === null ? '' : diff === 0 ? 'No change' : `<span class="${diff < 0 ? 'better' : 'worse'}">${Math.abs(diff)} ${diff < 0 ? 'fewer' : 'more'}</span>`}</td>
<td data-value="${s?.speed ?? -1}">${s ? (s.speed === null ? '<span class="soft">Not checked</span>' : `<span class="with-bar">${meter(s.speed)}${s.speed}</span>`) : ''}</td>
<td data-value="${s?.scan ?? ''}">${r.job?.status === 'running' ? `<span class="working">Scanning now</span><small data-live-line="${r.id}"></small>` : s ? esc(stampDate(s.scan)) : 'Not scanned yet'}</td><td data-value="${r.next ?? ''}">${nextText(r.next)}</td></tr>`;
  }).join('')}</tbody></table></div>${severityLegend}<p class="nothing" data-nothing hidden>No client matches.</p></section>`;
}
