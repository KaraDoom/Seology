import { APP_NAME, LIMITS } from '../config.ts';
import { plural } from '../checks/context.ts';
import { rankingText } from '../client.ts';
import type { Comparison } from '../compare.ts';
import type { ClientData } from '../data/import.ts';
import type { Section } from '../data/sections.ts';
import type { Check, Fix } from '../fixes/engine.ts';
import type { Proposal } from '../fixes/proposals.ts';
import type { Job, JobKind } from '../job.ts';
import { EVERY } from '../schedule.ts';
import type { Estimate } from '../report/ai.ts';
import { esc, type Report } from '../report/html.ts';
import type { Problem } from '../report/problems.ts';
import type { ClientInput } from '../types.ts';
import { MIN_PASSWORD } from './auth.ts';
import { dataCharts } from './dashboard.ts';

export const host = (url: string) => new URL(url).host.replace(/^www\./, '');
export const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const stampDate = (stamp: string) => when(`${stamp.slice(0, 10)}T${stamp.slice(11).replaceAll('-', ':')}Z`);

const ICONS = {
  // From Lucide (https://lucide.dev), ISC License.
  clients: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
  settings: '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>',
  website: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  '/links': '<path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13"/><path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11"/><path d="m9 15 6-6"/>',
  '/access': '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
  '': '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  '/pages': '<path d="M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8"/><path d="M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z"/><path d="M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1"/>',
  '/data': '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  '/competitors': '<path d="m13 19 6-6"/><path d="M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5"/><path d="m14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="m5 14 4 4"/><path d="m5 21-2-2"/><path d="M7.5 16.5 4 20"/>',
  '/reports': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  '/fixes': '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/>',
  '/details': '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
};
const icon = (name: keyof typeof ICONS) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${ICONS[name]}</svg>`;

const TABS = [['', 'Overview'], ['/pages', 'Pages'], ['/data', 'Google data'], ['/links', 'Backlinks'], ['/competitors', 'Competitors'], ['/reports', 'Reports'], ['/fixes', 'Fixes'], ['/access', 'Client login'], ['/details', 'Details']] as const;
export type Tab = (typeof TABS)[number][0];

/** Where you are, for the menu. null on pages for visitors who are not logged in. */
export type Place = { at: 'clients' | 'website' | 'settings' } | { at: 'client'; id: string; name: string; tab: Tab; counts: Partial<Record<Tab, number>> } | null;

function menu(place: Place): string {
  if (!place) return `<header class="plainbar"><a class="brand" href="/">${esc(APP_NAME)}</a></header>`;
  const item = (href: string, name: string, art: keyof typeof ICONS, here: boolean, count?: number) => `<a href="${href}"${here ? ' aria-current="page"' : ''}>${icon(art)}<span>${name}</span>${count === undefined ? '' : `<small>${count}</small>`}</a>`;
  const client = place.at === 'client'
    ? `<p>${esc(place.name)}</p>${TABS.map(([path, name]) => item(`/clients/${place.id}${path}`, name, path, path === place.tab, place.counts[path])).join('')}` : '';
  return `<header class="menu"><a class="brand" href="/">${esc(APP_NAME)}</a><nav aria-label="Main">${item('/', 'Clients', 'clients', place.at === 'clients')}${client}${item('/website', 'Website', 'website', place.at === 'website')}${item('/settings', 'Settings', 'settings', place.at === 'settings')}</nav><form method="post" action="/logout"><button>Log out</button></form></header>`;
}

export function layout(title: string, body: string, place: Place): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} | ${esc(APP_NAME)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/app.css">
<script src="/app.js" defer></script>
</head>
<body${place ? ' class="app"' : ''}>
${menu(place)}
<main>${body}</main>
</body>
</html>
`;
}

export const note = (messages: string[], bad = true) =>
  messages.length ? `<div class="note${bad ? ' bad' : ''}" role="${bad ? 'alert' : 'status'}">${messages.length === 1 ? `<p>${esc(messages[0]!)}</p>` : `<ul>${messages.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`}</div>` : '';

export const message = (title: string, text: string) => `<div class="narrow"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Go to your clients</a></p></div>`;

export const loginPage = (faults: string[] = []) => `<div class="narrow"><h1>Log in</h1><br>${note(faults)}
<form method="post" action="/login" class="sheet"><div class="field"><label for="password">Password</label><input type="password" id="password" name="password" autocomplete="current-password" required autofocus></div>
<button class="main">Log in</button></form><p class="soft small" style="margin-top:16px">Are you a client? <a href="/client">Log in here</a>.</p></div>`;

export const setupPage = (faults: string[] = [], code = '') => `<div class="narrow"><div class="head"><div><h1>Choose your password</h1><p>You are the only person who can log in. The password protects your clients’ data.</p></div></div>${note(faults)}
<form method="post" action="/setup" class="sheet">
<div class="field"><label for="code">Setup code</label><p class="hint">Shown in the window where you started ${esc(APP_NAME)}, or set as SETUP_CODE where it is hosted.</p><input type="text" id="code" name="code" value="${esc(code)}" autocomplete="off" required></div>
<div class="field"><label for="password">New password</label><p class="hint">At least ${MIN_PASSWORD} characters. A few unrelated words work well.</p><input type="password" id="password" name="password" minlength="${MIN_PASSWORD}" autocomplete="new-password" required></div>
<button class="main">Save password</button></form></div>`;

export const noClients = () => `<div class="sheet narrow"><h1>Add your first client</h1><p>Enter the website, the business and the searches that matter. ${esc(APP_NAME)} then reads the site and explains what may be holding it back.</p><a class="button main" href="/new">Add client</a></div>`;

export function clientForm(action: string, input: Partial<ClientInput>, faults: string[], isNew: boolean, scheduleNeeds?: string): string {
  const area = (name: string, label: string, hint: string, value: string[] = []) =>
    `<div class="field"><label for="${name}">${label}</label><p class="hint">${hint}</p><textarea id="${name}" name="${name}">${esc(value.join('\n'))}</textarea></div>`;
  const text = (name: string, label: string, value = '', hint = '') =>
    `<div class="field"><label for="${name}">${label}</label>${hint ? `<p class="hint">${hint}</p>` : ''}<input type="text" id="${name}" name="${name}" value="${esc(value)}"></div>`;
  return `${note(faults)}<form method="post" action="${action}" class="sheet">
${isNew ? text('siteUrl', 'Website', input.siteUrl, 'For example example.com') : `<input type="hidden" name="siteUrl" value="${esc(input.siteUrl ?? '')}">`}
<div class="pair">${text('businessType', 'Type of business', input.businessType)}${text('city', 'City', input.city)}</div>
${area('targetSearches', 'Searches the client wants to appear for', 'One per line, up to 20.', input.targetSearches)}
${area('competitors', 'Competitor websites', `One per line, up to ${LIMITS.competitors}.`, input.competitors)}
${area('observedRankings', 'Rankings you have seen yourself', 'One per line, such as: boiler repair leeds = 14. Write “none” if the site was not there. Add “on 2026-01-05” for another day than today.', input.observedRankings?.map(rankingText))}
${area('privateWords', 'Words to keep from the AI', 'Names of people, one per line. Emails, phone numbers and addresses are always removed.', input.privateWords)}
${text('repoUrl', 'GitHub repository', input.repoUrl, 'Only needed for fixes on a Next.js site, such as https://github.com/owner/name. Leave it empty for WordPress.')}
<div class="field"><label for="scanEvery">Scan by itself</label><p class="hint">${scheduleNeeds ? esc(scheduleNeeds) : 'Finds new problems without you having to remember. Every scan shows up in the trend.'}</p><select id="scanEvery" name="scanEvery"><option value="">Only when I ask</option>${Object.entries(EVERY).map(([value, e]) => `<option value="${value}"${input.scanEvery === value ? ' selected' : ''}>${e.word}</option>`).join('')}</select></div>
<div class="field"><label class="check"><input type="checkbox" name="permission" value="yes"${input.permissionConfirmed ? ' checked' : ''}><span>The client has given permission to scan this site</span></label></div>
<button class="main">${isNew ? 'Add client' : 'Save'}</button></form>`;
}

export const clientHead = (input: ClientInput, action = '') =>
  `<div class="head"><div><h1>${esc(host(input.siteUrl))}</h1><p class="soft">${esc(input.businessType)} in ${esc(input.city)}</p></div>${action}</div>`;

export const scanButton = (id: string, first: boolean) =>
  `<form method="post" action="/clients/${id}/scan"><button class="main" data-busy="Starting">${first ? 'Scan this site' : 'Scan again'}</button></form>`;

const WORKING: Record<JobKind, [title: string, text: string]> = {
  scan: ['Scanning', 'The site is read slowly, about one page per second, to be polite. You can close this page and come back.'],
  report: ['Making the report', 'Gemini is writing. Its answer is then checked against the findings.'],
  fix: ['Working on the code', 'Building and testing can take several minutes. You can close this page and come back.'],
};

/** Changes whenever a scan starts or ends. */
export const jobState = (job: Job | null) => (job ? `${job.status} ${job.startedAt}` : '');

/** A page that notices by itself when a scan starts, moves on or ends. Where reads are limited it looks less often. */
export function liveBox(clients: { id: string; job: Job | null }[], metered: boolean, body: string): string {
  const states = Object.fromEntries(clients.map((c) => [c.id, jobState(c.job)]));
  return `<div data-live="${esc(JSON.stringify(states))}" data-fast="${metered ? 10_000 : 2000}" data-slow="${metered ? 300_000 : 15_000}">${body}<p class="soft small live" data-live-note hidden></p></div>`;
}

export const progress = (id: string, job: Job, kind: JobKind, waitMs: number) => `<section class="sheet" data-job="/clients/${id}/jobs/${kind}" data-wait="${waitMs}" aria-live="polite"><h2 style="margin-top:0">${WORKING[kind][0]}</h2>
<p class="soft">${WORKING[kind][1]}</p><ol class="progress">${job.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></section>`;

const found = (items: { url: string; message: string; evidence: string }[]) =>
  `<ul class="found">${items.map((i) => `<li>${esc(i.message)}<span>${esc(i.url)}</span><span>${esc(i.evidence)}</span></li>`).join('')}</ul>`;

const row = (severity: string, word: string, title: string, right: string, body: string) =>
  `<details><summary><span class="sev">${severity ? `<i class="s-${severity}"></i>` : ''}${word}</span><b>${esc(title)}</b><span class="soft small">${right}</span></summary><div class="body">${body}</div></details>`;

export function comparePage(id: string, scans: string[], from: string, to: string, c: Comparison): string {
  const pick = (name: string, label: string, chosen: string) =>
    `<div><label for="${name}">${label}</label><select id="${name}" name="${name}">${scans.map((s) => `<option value="${s}"${s === chosen ? ' selected' : ''}>${esc(stampDate(s))}</option>`).join('')}</select></div>`;
  const group = (title: string, empty: string, items: { url: string; message: string; evidence: string }[]) =>
    `<h2 id="${title.toLowerCase().replaceAll(' ', '-')}">${title} (${items.length})</h2>${items.length ? `<div class="sheet">${found(items)}</div>` : `<p class="soft">${empty}</p>`}`;
  return `<p><a href="/clients/${id}">Back to the overview</a></p><form class="sheet actions" method="get">${pick('from', 'Before', from)}${pick('to', 'After', to)}<button class="plain" style="align-self:flex-end">Compare</button></form>
<nav class="jump" aria-label="Results">${[['fixed', 'Fixed', c.fixed], ['new', 'New', c.added], ['still-there', 'Still there', c.still], ['cannot-tell', 'Cannot tell', c.unknown]].map(([at, name, list]) => `<a href="#${at}"><b>${list!.length}</b>${name}</a>`).join('')}</nav>
${group('Fixed', 'Nothing was fixed between these scans.', c.fixed)}
${group('New', 'No new problems.', c.added)}
${group('Still there', 'Nothing was left over.', c.still)}
${group('Cannot tell', 'Every earlier problem was looked at again.', c.unknown.map((u) => ({ ...u.finding, evidence: u.reason })))}`;
}

export function dataPage(id: string, data: ClientData, sections: Section[], faults: string[]): string {
  const some = data.files.length > 0;
  const files = data.files.length ? `<div class="wide"><table><thead><tr><th>File</th><th>Read as</th><th></th></tr></thead><tbody>${data.files.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(f.use)}</td><td class="num"><form method="post" action="/clients/${id}/data/delete"><input type="hidden" name="name" value="${esc(f.name)}"><button class="plain danger" aria-label="Remove ${esc(f.name)}">Remove</button></form></td></tr>`).join('')}</tbody></table></div>` : '';
  const table = (s: Section) => `<h2 id="${s.id}">${esc(s.title)}</h2>${s.skipped ? `<p class="soft">Skipped. ${esc(s.skipped)}</p>` : `${s.rows.length ? `<div class="wide"><table data-sort><thead><tr>${s.columns.map((c, i) => `<th${i ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p>Nothing stood out.</p>'}<p class="soft small" style="margin-top:8px">${esc(s.note)}</p>`}`;
  return `${note(faults)}${dataCharts(data, sections)}<details class="card fold"${some && !faults.length ? '' : ' open'}><summary>${some ? 'Add or replace files' : 'Add exports'}</summary>
<form method="post" action="/clients/${id}/data" enctype="multipart/form-data"><div class="field"><label for="files">CSV files</label><input type="file" id="files" name="files" accept=".csv,.tsv,.txt" multiple required></div>
<div class="field"><label class="check"><input type="checkbox" name="previous" value="yes"><span>These cover an earlier period, to compare with</span></label></div>
<button class="main" data-busy="Uploading">Upload</button></form>
<details style="margin-top:20px"><summary>Where to find the files</summary>
<p style="margin-top:12px"><b>Search Console:</b> open Performance, choose Compare for the dates, then Export and Download CSV. Unzip it and upload Queries.csv and Pages.csv.</p>
<p><b>Analytics:</b> open Reports, Engagement, Landing page. Add Bounce rate if it is missing, then Share, Download and CSV. A file with the columns Page, Calls and Forms also works.</p>
<p><b>Google Ads:</b> open the Search terms report, then Download and .csv.</p><p>Use English as the language of each account while exporting. The files stay here and are never sent to an AI.</p></details>
${files}</details>${sections.map(table).join('')}`;
}

export interface ReportRow {
  name: string;
  report: Report;
}

export function reportsPage(id: string, rows: ReportRow[], scanned: boolean, ai: { model: string; keyed: boolean; estimate: Estimate | null }, faults: string[]): string {
  const make = !scanned ? '<p>Scan the site first. A report is made from the latest scan.</p>' : `<div class="pair">
<form method="post" action="/clients/${id}/reports"><h3>Standard wording</h3><p class="soft">Uses ${esc(APP_NAME)}’s own explanations. Nothing leaves this computer or server.</p><button class="main" data-busy="Making the report">Make report</button></form>
<form method="post" action="/clients/${id}/reports"><input type="hidden" name="ai" value="yes"><h3>Wording by Gemini</h3>${ai.keyed && ai.estimate
    ? `<p class="soft">Sends about ${ai.estimate.inputTokens.toLocaleString('en-GB')} tokens of public scan findings to ${esc(ai.model)}. Free on Google’s free tier, about $${ai.estimate.paidDollars.toFixed(2)} on the paid tier. Claims without evidence are thrown out.</p><button class="plain" data-busy="Waiting for Gemini">Make report with AI</button>`
    : '<p class="soft">Add a Gemini key under <a href="/settings">Settings</a> to use this. The key is free.</p>'}</form></div>`;
  return `${note(faults)}<section class="sheet"><h2 style="margin-top:0">New report</h2>${make}</section>
${rows.length ? `<h2>Reports</h2><div class="wide"><table><thead><tr><th>Made</th><th>Wording</th><th>State</th><th>Client can open</th></tr></thead><tbody>${rows.map((r) => `<tr><td><a href="/clients/${id}/reports/${r.name}">${esc(stampDate(r.name))}</a></td><td>${r.report.ai ? 'Gemini, checked' : 'Standard'}</td><td>${r.report.approvedAt ? `Approved ${esc(when(r.report.approvedAt))}` : 'Draft'}</td><td>${r.report.shared ? (r.report.shared === 'paid' ? 'Full report' : 'Free report') : 'Nothing'}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
}

export function reportPage(id: string, name: string, report: Report, faults: string[]): string {
  const at = `/clients/${id}/reports/${name}`;
  const field = (p: Problem, key: 'title' | 'explanation' | 'likelyReason' | 'action', label: string) =>
    `<div class="field"><label for="${p.ref}-${key}">${label}</label>${key === 'title' ? `<input type="text" id="${p.ref}-${key}" name="${p.ref}.${key}" value="${esc(p[key])}">` : `<textarea id="${p.ref}-${key}" name="${p.ref}.${key}">${esc(p[key])}</textarea>`}</div>`;
  const rejected = report.ai?.rejected ?? [];
  return `<p><a href="/clients/${id}/reports">All reports</a></p>${note(faults)}
<section class="sheet"><h2 style="margin-top:0">${report.approvedAt ? 'Approved' : 'Draft'}</h2>
<p>${report.approvedAt ? `Approved ${esc(when(report.approvedAt))}. Open a report and print it, or save it as a PDF from the print window.` : 'Read both reports first. They stay marked DRAFT until you approve them.'}</p>
<div class="actions"><a class="button plain" href="${at}/free" target="_blank">Open free report</a><a class="button plain" href="${at}/paid" target="_blank">Open full report</a>${report.approvedAt ? '' : `<form method="post" action="${at}/approve"><button class="main">Approve both</button></form>`}</div>
${report.approvedAt ? `<form method="post" action="${at}/share" class="share"><p><b>${report.shared ? `The client can open the ${report.shared === 'paid' ? 'full' : 'free'} report` : 'Not shared with the client'}</b> <a href="/clients/${id}/access">Client login</a></p><div class="seg">${([['', 'Not shared'], ['free', 'Free report'], ['paid', 'Full report']] as const).map(([value, word]) => `<button name="version" value="${value}" aria-pressed="${(report.shared ?? '') === value}">${word}</button>`).join('')}</div></form>` : ''}
${report.ai ? `<p class="soft small" style="margin:16px 0 0">Wording by ${esc(report.ai.model)}. ${esc(report.ai.cost)}${rejected.length ? ` ${plural(rejected.length, 'answer')} thrown out and replaced with standard wording: ${esc(rejected.map((r) => `${r.ref} ${r.reason}`).join('; '))}.` : ''}</p>` : ''}</section>
<h2>Change the wording</h2><p class="soft">Saving turns the report back into a draft. Promises and claims of certainty are refused.</p>
<form method="post" action="${at}/edit"><div class="list">${report.problems.map((p) => row(p.severity, p.ref, p.title, p.source === 'ai' ? 'Gemini' : 'Standard', `${field(p, 'title', 'Title')}${field(p, 'explanation', 'Explanation')}${field(p, 'likelyReason', 'Likely reason')}${field(p, 'action', 'What to do')}`)).join('')}</div><p style="margin-top:16px"><button class="plain">Save wording</button></p></form>`;
}

export const detailsPage = (id: string, input: ClientInput, faults: string[], saved: boolean, scheduleNeeds?: string) => `${saved ? note(['Saved.'], false) : ''}${clientForm(`/clients/${id}/details`, input, faults, false, scheduleNeeds)}
<h2>Delete this client</h2><form method="post" action="/clients/${id}/delete" class="sheet"><p>Removes the scans, uploaded files, reports and fixes kept here. The website and its GitHub repository are not touched.</p>
<div class="field"><label for="confirm">Type ${id} to confirm</label><input type="text" id="confirm" name="confirm" autocomplete="off" required></div><button class="plain danger">Delete client</button></form>`;

const RESULT = { passed: 'Passed', failed: 'Failed', skipped: 'Not run' } as const;
const checkWord = (c: Check) => `<span class="sev${c.result === 'failed' ? ' bad' : ''}">${RESULT[c.result]}</span>`;

/** A clone that is built here, a copy read from GitHub, or a live WordPress site. */
export type CodeKind = 'clone' | 'hosted' | 'wordpress';

const fixState = (f: Fix) => (f.live ? (f.undoneAt ? 'Undone' : f.pullRequest ? 'On the website' : 'Waiting for you') : f.pullRequest ? (f.pullRequest.opened ? 'Pull request opened' : 'Branch sent') : 'Waiting for you');

export function fixesPage(id: string, fixes: Fix[], proposals: Proposal[], faults: string[], kind: CodeKind, canDisconnect: boolean): string {
  const ready = proposals.filter((p) => !p.blocked);
  const blocked = proposals.filter((p) => p.blocked);
  const field = (f: Proposal['fields'][number], n: number) =>
    `<div class="field"><label for="f${n}-${f.name}">${esc(f.label)}${f.required ? '' : ' <span class="soft">(optional)</span>'}</label>${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}<input type="text" id="f${n}-${f.name}" name="${f.name}" maxlength="500"${f.required ? ' required' : ''}></div>`;
  return `${note(faults)}<div class="actions"><form method="post" action="/clients/${id}/fixes/code"><button class="plain" data-busy="Reading">${kind === 'wordpress' ? 'Read the site again' : 'Get the latest code'}</button></form><p class="soft" style="margin:0">${kind === 'wordpress' ? 'Fixes use the text WordPress holds and the latest scan.' : 'Fixes start from the main branch and the latest scan.'}</p></div>
${fixes.length ? `<h2>Your fixes</h2><div class="wide"><table><thead><tr><th>Fix</th><th>Page</th><th>Checks</th><th>State</th></tr></thead><tbody>${fixes.map((f) => `<tr><td><a href="/clients/${id}/fixes/${f.name}">${esc(f.title)}</a></td><td>${esc(new URL(f.page).pathname)}</td><td>${f.checks.some((c) => c.result === 'failed') ? '<span class="bad">Failed</span>' : f.checks.every((c) => c.result === 'skipped') ? 'Not run' : 'Passed'}</td><td>${fixState(f)}</td></tr>`).join('')}</tbody></table></div>` : ''}
<h2>Fixes you can make</h2>${ready.length ? `<div class="list two">${ready.map((p, n) => `<details><summary><b>${esc(p.title)}</b><span class="soft small">${esc(decodeURI(new URL(p.page).pathname))}</span></summary><div class="body"><p>${esc(p.what)}</p><form method="post" action="/clients/${id}/fixes"><input type="hidden" name="key" value="${esc(p.key)}">${p.fields.map((f) => field(f, n)).join('')}<button class="main" data-busy="Starting">Make this fix</button></form></div></details>`).join('')}</div>` : '<p>Nothing in the latest scan can be fixed automatically.</p>'}
${blocked.length ? `<h2>${kind === 'wordpress' ? 'To do by hand' : 'Needs a developer'}</h2><div class="list two">${blocked.map((p) => `<details><summary><b>${esc(p.title)}</b><span class="soft small">${esc(decodeURI(new URL(p.page).pathname))}</span></summary><div class="body"><p>${esc(p.blocked!)}</p></div></details>`).join('')}</div>` : ''}${kind === 'wordpress' && canDisconnect ? `<h2>WordPress login</h2><form method="post" action="/clients/${id}/fixes/disconnect" class="sheet"><p>Removes the login from this computer or server. Also delete the application password in WordPress, under Users, Profile.</p><button class="plain danger">Disconnect</button></form>` : ''}`;
}

const BEFORE: Record<CodeKind, string> = {
  clone: '<b>Only do this for code you trust.</b> Checking a fix installs the site’s packages and runs its build and tests here.',
  hosted: 'This kind of hosting cannot build the site, so a fix is not tested here. The pull request runs the checks that the repository has. On a PC or VPS the site is built first.',
  wordpress: 'This only reads the published pages and posts. An approved fix changes the live website at once, because WordPress has no test copy here. You can undo it afterwards.',
};

export const getCodePage = (id: string, source: string, faults: string[], kind: CodeKind) => `${note(faults)}<section class="sheet"><h2 style="margin-top:0">${kind === 'wordpress' ? 'Read the site' : 'Get the code'}</h2><p>${esc(APP_NAME)} reads ${esc(source)} and looks for findings it can fix. Nothing is changed until you approve a fix.</p>
<p>${BEFORE[kind]}</p><form method="post" action="/clients/${id}/fixes/code"><button class="main" data-busy="Reading">${kind === 'wordpress' ? 'Read the site' : 'Get the code'}</button></form></section>`;

const diffHtml = (diff: string) => esc(diff).split('\n').map((l) => (/^\+(?!\+\+)/.test(l) ? `<span class="plus">${l}</span>` : /^-(?!--)/.test(l) ? `<span class="minus">${l}</span>` : l)).join('\n');

export function fixPage(id: string, fix: Fix, faults: string[]): string {
  const at = `/clients/${id}/fixes/${fix.name}`;
  const failed = fix.checks.some((c) => c.result === 'failed');
  const pr = fix.pullRequest;
  const state = fix.live ? (pr
    ? `<h2 style="margin-top:0">${fix.undoneAt ? 'Undone' : 'On the website'}</h2><p>${fix.undoneAt ? `The text from before was put back ${esc(when(fix.undoneAt))}.` : `Changed ${esc(when(pr.at))}. If the site uses a cache, visitors may see it a little later. Scan the site again to see the effect.`}</p><div class="actions"><a class="button plain" href="${esc(pr.url)}" target="_blank" rel="noreferrer">Open the page</a>${fix.undoneAt ? '' : `<form method="post" action="${at}/undo"><button class="plain danger" data-busy="Putting it back">Undo this change</button></form>`}</div>`
    : `<h2 style="margin-top:0">Ready for you to check</h2><p><b>Approving changes the live website at once.</b> Nothing else on the page is touched, and you can undo it here. If the page was changed in WordPress in the meantime, nothing is sent.</p><div class="actions"><form method="post" action="${at}/approve"><button class="main" data-busy="Changing the website">Approve and change the website</button></form><form method="post" action="${at}/discard"><button class="plain danger">Discard</button></form></div>`) : pr
    ? `<h2 style="margin-top:0">${pr.opened ? 'Pull request opened' : 'Branch sent to GitHub'}</h2><p>${pr.opened ? 'Review and merge it on GitHub.' : 'Open the pull request with the link below.'} Once it is live, scan the site again and compare the scans to see what changed.</p><div class="actions"><a class="button main" href="${esc(pr.url)}" target="_blank" rel="noreferrer">${pr.opened ? 'Open pull request' : 'Create the pull request'}</a>${`<a class="button plain" href="/clients/${id}/compare">Compare scans</a>`}</div>`
    : `<h2 style="margin-top:0">Ready for you to check</h2><p>Approving sends the branch <code>${esc(fix.branch)}</code> to GitHub and opens a pull request. It does not merge or publish anything.</p>${failed ? note(['A check failed. Read its output below before you approve.']) : fix.changes ? note(['This change has not been built or tested. Wait for the checks on the pull request before you merge it.'], false) : ''}<div class="actions"><form method="post" action="${at}/approve"><button class="main" data-busy="Sending to GitHub">Approve and open pull request</button></form><form method="post" action="${at}/discard"><button class="plain danger">Discard</button></form></div>`;
  return `<p><a href="/clients/${id}/fixes">All fixes</a></p>${note(faults)}<section class="sheet">${state}</section>
<h2>${esc(fix.title)}</h2><p class="soft">${esc(fix.page)}</p><pre>${diffHtml(fix.diff)}</pre>
${fix.live ? '' : `<h2>Checks</h2><div class="list">${fix.checks.map((c) => `<details><summary>${checkWord(c)}<b>${esc(c.name)}</b><span></span></summary><div class="body"><pre>${esc(c.output || 'No output.')}</pre></div></details>`).join('')}</div>`}`;
}

export interface KeyState {
  name: string;
  label: string;
  hint: string;
  set: boolean;
}

export function settingsPage(keys: KeyState[], editable: boolean, faults: string[], saved: boolean): string {
  return `<div class="narrow"><div class="head"><h1>Settings</h1></div>${note(faults)}${saved ? note(['Saved.'], false) : ''}
<form method="post" action="/settings" class="sheet"><h2 style="margin-top:0">Keys</h2><p class="soft">${editable ? 'Kept in the .env file on this computer or server, and never shown again.' : 'This copy is hosted, so set these as environment variables in the hosting settings.'}</p>
${keys.map((k) => `<div class="field"><label for="${k.name}">${esc(k.label)}</label><p class="hint">${k.hint} ${k.set ? '<b>Saved.</b>' : 'Not set.'}</p>${editable ? `<input type="password" id="${k.name}" name="${k.name}" autocomplete="off" placeholder="${k.set ? 'Leave empty to keep it' : ''}">` : `<code>${k.name}</code>`}</div>`).join('')}
${editable ? '<button class="main">Save keys</button>' : ''}</form>
<form method="post" action="/settings/password" class="sheet"><h2 style="margin-top:0">Password</h2>
<div class="field"><label for="current">Current password</label><input type="password" id="current" name="current" autocomplete="current-password" required></div>
<div class="field"><label for="next">New password</label><p class="hint">At least ${MIN_PASSWORD} characters.</p><input type="password" id="next" name="next" minlength="${MIN_PASSWORD}" autocomplete="new-password" required></div>
<button class="plain">Change password</button></form></div>`;
}
