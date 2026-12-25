import { plural } from '../checks/context.ts';
import type { Access } from '../access.ts';
import type { Authority } from '../data/authority.ts';
import { linkSection, type LinkData } from '../data/links.ts';
import type { ScanFile } from '../output.ts';
import { CURRENCIES, money, type Payment } from '../payments.ts';
import { esc, type Report } from '../report/html.ts';
import type { ClientInput } from '../types.ts';
import type { Enquiry, Website } from '../website.ts';
import { columns, num, tip } from './charts.ts';
import { card, day, pathOf, tile } from './dashboard.ts';
import { host, note, stampDate, when } from './views.ts';

/** Bars that lie down, for names with a number each. */
function ranked(rows: { name: string; value: number; below?: string }[]): string {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return `<ul class="bars wide-names">${rows.map((r) => `<li><div tabindex="0"${tip(`${num(r.value)} ${r.value === 1 ? 'link' : 'links'}`, r.name, ...(r.below ? [r.below] : []))}><span class="name">${esc(r.name)}</span><span class="track"><span class="split" style="width:${((r.value / max) * 100).toFixed(1)}%"><i class="one" style="flex-grow:1"></i></span></span><span class="num">${num(r.value)}</span></div></li>`).join('')}</ul>`;
}

const HOW = `<p>In Search Console, open <b>Links</b>. Under External links, open “Top linked pages” and “Top linking sites” and export each as CSV. For single links, choose Export external links, then Latest links. Upload the files under Google data. Use English as the language of the account.</p>`;

export function linksPage(id: string, links: LinkData, scan: ScanFile | null, authority: Authority | null, rivals: number, keyed: boolean, faults: string[]): string {
  const { sites, targets, list, texts } = links;
  const out: string[] = [note(faults)];
  const some = sites || targets || list || texts;
  if (!some) out.push(card('No links yet', '', `<p>Links from other websites help Google trust a site, and no scan can see them. Google shows you a part of them for free.</p>${HOW}<a class="button main" href="/clients/${id}/data">Add the files</a>`));
  else {
    const all = sites?.reduce((n, s) => n + s.links, 0) ?? targets?.reduce((n, t) => n + t.links, 0) ?? list?.length ?? null;
    const lost = scan && targets ? linkSection(links, scan) : null;
    out.push(`<div class="tiles">${tile('Websites that link here', sites ? num(sites.length) + (sites.length >= 1000 ? '<em> or more</em>' : '') : null, sites ? 'As far as Google shows them' : 'Add “Top linking sites”')}${tile('Links', all === null ? null : num(all), 'Several can come from one website')}${tile('Pages others link to', targets ? num(targets.length) : null, targets ? 'Pages of this site' : 'Add “Top linked pages”')}${tile('Links that lead nowhere', lost && !lost.skipped ? num(lost.rows.length) : null, lost ? esc(lost.skipped ?? lost.note) : 'Needs “Top linked pages” and a scan')}</div>`);
    const share = sites?.length && all ? (sites.reduce((m, s) => Math.max(m, s.links), 0) / all) : 0;
    const top = sites?.length ? card('Who links most', share > 0.5 ? `More than half of all links come from one website, so the number of websites says more than the number of links.` : 'One link from ten websites usually says more than ten links from one.', ranked(sites.toSorted((a, b) => b.links - a.links).slice(0, 10).map((s) => ({ name: s.site, value: s.links, ...(s.pages !== null && { below: `To ${plural(s.pages, 'page')}` }) })))) : '';
    const dated = list?.filter((l) => l.seen) ?? [];
    const months = [...Map.groupBy(dated, (l) => l.seen!.slice(0, 7))].sort(([a], [b]) => a.localeCompare(b)).slice(-12);
    const seen = months.length > 1 ? card('When Google last saw them', 'A link that was not seen for a long time may be gone. This is not the day a link was made.', columns('Links by month', months.map(([m, l]) => ({ label: new Date(`${m}-01`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }), value: String(l.length), tip: [plural(l.length, 'link'), m], parts: [{ cls: 'one', value: l.length }] })))) : '';
    if (top || seen) out.push(top && seen ? `<div class="split-2">${top}${seen}</div>` : top + seen);
    if (targets?.length) {
      const answer = (url: string) => (scan?.pages.find((p) => p.url === url || p.url === `${url}/` || `${p.url}/` === url) ?? null);
      out.push(card('Pages others link to', 'Beside what the last scan found there.', `<div class="scroll"><table data-sort><thead><tr><th>Page</th><th class="num">Links</th><th class="num">Websites</th><th>Does it load?</th></tr></thead><tbody>${targets.slice(0, 100).map((t) => {
        const page = answer(t.url);
        return `<tr><td>${esc(pathOf(t.url))}</td><td class="num">${num(t.links)}</td><td class="num">${t.sites === null ? 'Not in file' : num(t.sites)}</td><td>${!page || page.status === null ? '<span class="soft">Not checked</span>' : page.status >= 400 ? `<span class="bad">No, HTTP ${page.status}</span>` : 'Yes'}</td></tr>`;
      }).join('')}</tbody></table></div>`));
    }
    if (sites?.length || list?.length) {
      const rows = sites?.length ? sites.map((s) => [s.site, num(s.links), s.pages === null ? 'Not in file' : num(s.pages)]) : list!.map((l) => [l.from, l.seen ?? 'Not in file', '']);
      out.push(`<section class="card" data-explorer><header><h2>${sites?.length ? 'Every website that links here' : 'Single links'}</h2>${rows.length > 1000 ? '<p>The first 1,000.</p>' : ''}</header><div class="tools" hidden><input type="search" placeholder="Search websites" aria-label="Search websites" data-search><button type="button" class="link" data-clear hidden>Clear filters</button><p class="soft small" data-result role="status"></p></div>
<div class="scroll tall"><table data-sort><thead><tr>${sites?.length ? '<th>Website</th><th class="num">Links</th><th class="num">Pages linked</th>' : '<th>Linked from</th><th>Last seen by Google</th>'}</tr></thead><tbody>${rows.slice(0, 1000).map(([a, b, c]) => `<tr data-item><td>${esc(a!)}</td><td${sites?.length ? ' class="num"' : ''}>${esc(b!)}</td>${sites?.length ? `<td class="num">${esc(c!)}</td>` : ''}</tr>`).join('')}</tbody></table></div><p class="nothing" data-nothing hidden>Nothing matches.</p></section>`);
    }
    if (texts?.length) out.push(card('Words used in the links', 'Most used first. The business name and web address are normal here.', `<div class="chips">${texts.slice(0, 40).map((t) => `<span class="word">${esc(t)}</span>`).join('')}</div>`));
  }
  const compare = authority ? `<div class="scroll"><table data-sort><thead><tr><th>Website</th><th class="num">Websites linking there</th><th class="num">Score of 10</th></tr></thead><tbody>${authority.sites.map((s, i) => `<tr><td>${i ? esc(s.domain) : `<b>${esc(s.domain)}</b>`}</td><td class="num">${s.linkingSites === null ? 'Not known' : num(s.linkingSites)}</td><td class="num">${s.score === null ? 'Not known' : s.score.toFixed(1)}</td></tr>`).join('')}</tbody></table></div><p class="soft small">Asked ${esc(when(authority.askedAt))}. Counts by Open PageRank from ${esc(authority.asOf || 'an unknown date')}. The score is theirs, and Google does not use it.</p>` : '';
  out.push(card('Compared with competitors', 'An outside count of how many websites link to each one. Only the domain names are sent.', `${compare}${keyed ? `<form method="post" action="/clients/${id}/links"><button class="${authority ? 'plain' : 'main'}" data-busy="Asking">${authority ? 'Ask again' : 'Compare now'}</button></form>${rivals ? '' : `<p class="soft small" style="margin-top:12px">No competitors are entered, so this shows only the client. <a href="/clients/${id}/details">Add competitors</a></p>`}` : `<p>${authority ? 'To ask again, add' : 'Not checked. Add'} an Open PageRank key under <a href="/settings">Settings</a>. It is free, but works from one internet address only, so on your PC or VPS and not on Vercel.</p>`}`));
  if (some) out.push(`<details class="card fold"><summary>How to update these files</summary>${HOW}</details>`);
  out.push('<p class="soft small">Search Console shows a part of all links. Never buy links: it breaks Google’s rules and can get a site removed from the results.</p>');
  return out.join('');
}

export function accessPage(id: string, input: ClientInput, access: Access | null, password: string | null, reports: { name: string; report: Report }[], payments: Payment[], off: string | null, address: string, faults: string[]): string {
  const at = `/clients/${id}/access`;
  const shared = reports.filter((r) => r.report.shared);
  const login = `<section class="card"><header><h2>${access ? 'Your client can log in' : 'Let your client log in'}</h2><p>They see only the approved reports you share and what you ask them to pay. Not the scans, the Google data or the fixes.</p></header>
${password ? `<div class="once" role="status"><p><b>Send this to your client. The password is shown only now.</b></p><dl><div><dt>Address</dt><dd>${esc(address)}</dd></div><div><dt>Website</dt><dd>${esc(host(input.siteUrl))}</dd></div><div><dt>Password</dt><dd><code>${esc(password)}</code></dd></div></dl></div>` : access ? `<p>Password made ${esc(when(access.createdAt))}. They log in at <a href="/client">${esc(address)}</a> with ${esc(host(input.siteUrl))}.</p>` : ''}
<div class="actions"><form method="post" action="${at}/grant"><button class="${access ? 'plain' : 'main'}">${access ? 'Make a new password' : 'Make a password'}</button></form>${access ? `<form method="post" action="${at}/remove"><button class="plain danger">Stop access</button></form>` : ''}</div>
<p class="soft small" style="margin-top:16px">If Gemini words your reports and this client is in the UK, the EU or Switzerland, turn on billing for the Gemini key first. Google’s terms ask for the paid tier once people there use the app.</p></section>`;
  const list = `<section class="card"><header><h2>What they can open</h2></header>${reports.length ? `<ul class="found">${reports.map((r) => `<li><a href="/clients/${id}/reports/${r.name}">Report of ${esc(stampDate(r.name))}</a><span>${r.report.shared === 'paid' ? 'Full report' : r.report.shared === 'free' ? 'Free report' : 'Not shared'}</span></li>`).join('')}</ul>${shared.length ? '' : '<p>Nothing is shared yet. Open a report to share it.</p>'}` : `<p>No report is approved yet. <a href="/clients/${id}/reports">Make one</a>, approve it and choose what to share.</p>`}</section>`;
  const table = payments.length ? `<div class="scroll"><table class="short"><thead><tr><th>For</th><th class="num">Amount</th><th>State</th><th></th></tr></thead><tbody>${payments.map((p) => `<tr><td>${esc(p.text)}${p.report ? `<small>Opens the full report of ${esc(stampDate(p.report))}</small>` : ''}</td><td class="num">${esc(money(p))}</td><td>${p.paidAt ? `Paid in test mode ${esc(day(p.paidAt))}` : 'Waiting'}</td><td class="num">${p.paidAt ? '' : `<form method="post" action="${at}/withdraw"><input type="hidden" name="payment" value="${p.id}"><button class="plain danger" aria-label="Withdraw ${esc(p.text)}">Withdraw</button></form>`}</td></tr>`).join('')}</tbody></table></div>` : '';
  const pay = `<section class="card"><header><h2>Payments</h2><p>Test mode. Stripe shows its real payment page, but no money moves.</p></header>${table}
${off ? `<p>${esc(off)} Add a test key under <a href="/settings">Settings</a>.</p>` : `<form method="post" action="${at}/ask" class="payform"><div class="field"><label for="text">What it is for</label><input type="text" id="text" name="text" maxlength="120" required></div>
<div class="pair"><div class="field"><label for="amount">Amount</label><input type="text" id="amount" name="amount" inputmode="decimal" required></div><div class="field"><label for="currency">Currency</label><select id="currency" name="currency">${CURRENCIES.map((c) => `<option>${c}</option>`).join('')}</select></div></div>
<div class="field"><label for="report">Open this full report once it is paid</label><select id="report" name="report"><option value="">None</option>${reports.map((r) => `<option value="${r.name}">${esc(stampDate(r.name))}</option>`).join('')}</select></div><button class="main">Ask for payment</button></form>`}</section>`;
  return `${note(faults)}<div class="split-2">${login}${list}</div>${pay}`;
}

export function connectPage(id: string, key: string, editable: boolean, wrong: boolean, faults: string[]): string {
  return `${note(faults)}${wrong ? note([`${key} is set, but does not look like user:application password.`]) : ''}<div class="split-2"><section class="card"><header><h2>WordPress</h2><p>For titles, descriptions, broken links and image descriptions.</p></header>
<ol class="steps"><li>In WordPress, open Users, Profile. The user must be an Administrator, or an Editor.</li><li>Under Application Passwords, enter “Seology” and choose Add.</li><li>Copy the password it shows.</li></ol>
${editable ? `<form method="post" action="/clients/${id}/fixes/connect"><div class="field"><label for="user">User name</label><input type="text" id="user" name="user" autocomplete="off" required></div><div class="field"><label for="password">Application password</label><p class="hint">Not the password you log in with. Kept in the .env file on this computer or server.</p><input type="password" id="password" name="password" autocomplete="off" required></div><button class="main">Connect</button></form>`
    : `<p>This copy is hosted, so add an environment variable in the hosting settings and redeploy:</p><p><code>${esc(key)}</code></p><p>Its value is the user name, a colon and the application password.</p>`}</section>
<section class="card"><header><h2>Next.js on GitHub</h2><p>For sites whose code is in a GitHub repository.</p></header><p>Add the address of the repository. A fix becomes a pull request that you or the developer merges.</p><a class="button plain" href="/clients/${id}/details">Open details</a></section></div>
<p class="soft small">Other systems, such as Wix or Shopify, have no automatic fixes. The full report says what to do on each page.</p>`;
}

export function websitePage(site: Website, enquiries: Enquiry[], faults: string[], saved: boolean, origin: string): string {
  const text = (name: 'name' | 'email', label: string, hint: string) => `<div class="field"><label for="${name}">${label}</label><p class="hint">${hint}</p><input type="text" id="${name}" name="${name}" value="${esc(site[name])}"></div>`;
  const area = (name: string, label: string, hint: string, value: string) => `<div class="field"><label for="${name}">${label}</label><p class="hint">${hint}</p><textarea id="${name}" name="${name}">${esc(value)}</textarea></div>`;
  return `<div class="head"><div><h1>Website</h1><p class="soft">${site.published ? `Published at <a href="${esc(origin)}/website/preview" target="_blank">${esc(new URL(origin).host)}</a>` : 'Not published. Visitors see only the login page.'}</p></div><a class="button plain" href="/website/preview" target="_blank">Preview</a></div>${note(faults)}${saved ? note(['Saved. Visitors see the change within a minute.'], false) : ''}
<div class="split-2"><form method="post" action="/website" class="card"><header><h2>What visitors read</h2><p>The page explains the check. These facts can only come from you, and what you leave empty is left out.</p></header>
${text('name', 'Business name', 'The name you work under.')}${text('email', 'Email', 'Shown on the page and in the privacy text.')}
${area('about', 'About you', 'Optional. Only what is true and can be shown.', site.about)}
${area('prices', 'Prices', 'Optional. One per line: name = price = what is included', site.prices.map((p) => [p.name, p.price, p.text].filter(Boolean).join(' = ')).join('\n'))}
${area('legal', 'Company details', 'Many countries want an address, a registration number or a tax number on a business website.', site.legal)}
<div class="field"><label class="check"><input type="checkbox" name="published" value="yes"${site.published ? ' checked' : ''}><span>Publish this website and let Google show it</span></label></div><button class="main">Save</button>
<p class="soft small" style="margin-top:16px">The privacy text is a plain description of what this app does, not legal advice. Have it checked before you take on clients.</p></form>
<section class="card" id="enquiries"><header><h2>Enquiries</h2><p>Kept for a year at most. There is no email alert, so look here.</p></header>${enquiries.length ? `<ul class="found">${enquiries.map((e) => `<li><b>${esc(e.name)}</b><span><a href="mailto:${esc(e.email)}">${esc(e.email)}</a>, ${esc(when(e.at))}</span><span>${esc(e.site)}</span>${e.message ? `<p>${esc(e.message)}</p>` : ''}<div class="actions"><a class="button plain" href="/new?site=${esc(encodeURIComponent(e.site))}">Add as client</a><form method="post" action="/website/remove"><input type="hidden" name="id" value="${e.id}"><button class="plain danger">Delete</button></form></div></li>`).join('')}</ul>` : '<p>None yet. The form on your website brings them here.</p>'}</section></div>`;
}
