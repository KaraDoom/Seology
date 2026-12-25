import { APP_NAME } from '../config.ts';
import { esc, route, verdict } from '../report/html.ts';
import type { Problem } from '../report/problems.ts';
import type { Website } from '../website.ts';
import { SEVERITY } from './charts.ts';
import { SAMPLE } from './sample.ts';
import { note } from './views.ts';

/** The public pages. Everything they say is what the app does, or what the owner entered. */

const paragraphs = (text: string) => text.split(/\n{2,}/).map((p) => `<p>${esc(p).replaceAll('\n', '<br>')}</p>`).join('');

export function siteLayout(site: Website, title: string, description: string, body: string, path: string, origin: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(origin + path)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/app.css">
<script src="/app.js" defer></script>
</head>
<body class="site">
<header class="site-top"><a class="brand" href="/">${esc(site.name || APP_NAME)}</a><nav aria-label="Main"><a href="/#checks">What is checked</a>${site.prices.length ? '<a href="/#prices">Prices</a>' : ''}<a href="/sample">Sample report</a><a href="/client">Client login</a></nav></header>
<main>${body}</main>
<footer class="site-foot"><div><b>${esc(site.name || APP_NAME)}</b>${site.email ? `<p><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>` : ''}</div><div>${site.legal ? paragraphs(site.legal) : ''}</div><p><a href="/privacy">Privacy</a></p></footer>
</body>
</html>
`;
}

const CHECKED: [name: string, text: string][] = [
  ['Reaching Google', 'Whether the site answers, whether robots.txt lets Google in, and whether pages ask to be hidden or point to the wrong main version.'],
  ['Page content', 'Titles, descriptions, main headings, very short pages, copies, and whether any page answers the searches that matter to you.'],
  ['Links', 'Links that lead nowhere, redirects that take detours, and pages nobody can reach from the menu.'],
  ['Business details', 'Whether the phone number, address and town are shown, and whether they agree with each other.'],
  ['Mobile speed', 'How the page loads on a phone, measured by Google.'],
  ['Competitors', 'Services, places and questions that up to three competitors cover and you do not.'],
];

/** Which finding belongs to which step of the example. */
const STEP = ['status_codes', 'robots_txt', 'noindex', 'canonical'];

function example(): string {
  const steps = route(SAMPLE);
  const found = (check: string): Problem | undefined => SAMPLE.problems.find((p) => p.check === check);
  return `<div class="demo" data-tabs><p class="demo-name">harbour-plumbing.example <span>Made-up business</span></p><p class="demo-verdict">${esc(verdict(steps))}</p>
<div class="demo-steps" role="tablist" aria-label="Google’s way in">${steps.map((s, i) => `<button type="button" role="tab" id="step-${i}" aria-controls="step-${i}-text" aria-selected="${i === 2}" class="${s.state}"><b>${s.word}</b><span>${esc(s.name)}</span></button>`).join('')}</div>
${steps.map((s, i) => {
    const p = found(STEP[i]!);
    const inner = p ? `<p class="sev"><i class="s-${p.severity}"></i>${SEVERITY[p.severity]}</p><h2>${esc(p.title)}</h2><p>${esc(p.items[0]!.message)}</p><code>${esc(new URL(p.items[0]!.url).pathname)}: ${esc(p.items[0]!.evidence)}</code><p><b>What to do.</b> ${esc(p.action)}</p>`
      : `<h2>${esc(s.name)}</h2><p>${esc(s.text)}.</p><p>${esc(SAMPLE.passed.find((f) => f.check === STEP[i])?.evidence ?? '')}</p>`;
    return `<div class="demo-text" role="tabpanel" id="step-${i}-text" aria-labelledby="step-${i}">${inner}</div>`;
  }).join('')}</div>`;
}

export interface AskState {
  faults: string[];
  form: Record<string, string>;
  sent: boolean;
}

export function sitePage(site: Website, origin: string, ask: AskState): string {
  const field = (name: string, label: string, type: string, extra = '') => `<div class="field"><label for="${name}">${label}</label><input type="${type}" id="${name}" name="${name}" value="${esc(ask.form[name] ?? '')}" ${extra}></div>`;
  const body = `<section class="hero"><div class="hero-text"><h1>Why isn’t Google showing your website?</h1><p>We follow Google’s way into your site and explain, in plain words, what may be in the way.</p>
<div class="actions"><a class="button main" href="#ask">Ask for a check</a><a class="button ghost" href="/sample">See a sample report</a></div></div>${example()}</section>
<section class="band" id="checks"><h2>What is checked</h2><dl class="checked">${CHECKED.map(([n, t]) => `<div><dt>${n}</dt><dd>${t}</dd></div>`).join('')}</dl></section>
<section class="band plainly"><h2>What you will not hear</h2><div><p class="large">“We guarantee the first page.”</p><p>Google does not publish everything that decides a ranking. You get likely reasons, each with the evidence behind it.</p></div><div><p class="large">“All fine.”</p><p>If something could not be looked at, the report says “not checked” and why.</p></div><div><p class="large">“We already changed it.”</p><p>Every fix is shown before it is made. Nothing on your site changes without a yes.</p></div></section>
${site.about ? `<section class="band about"><h2>About ${esc(site.name)}</h2><div>${paragraphs(site.about)}</div></section>` : ''}
${site.prices.length ? `<section class="band" id="prices"><h2>Prices</h2><dl class="prices">${site.prices.map((p) => `<div><dt>${esc(p.name)}</dt><dd class="price">${esc(p.price)}</dd><dd>${esc(p.text)}</dd></div>`).join('')}</dl></section>` : ''}
<section class="band ask" id="ask"><div><h2>Ask for a check</h2><p>Only for a website you own or manage. A check reads its public pages, slowly and without changing anything.</p></div>
${ask.sent ? `<div class="sent" role="status"><h3>Thank you</h3><p>Your message has arrived. ${esc(site.name)} will answer by email.</p></div>` : `<form method="post" action="/ask">${note(ask.faults)}
${field('name', 'Your name', 'text', 'autocomplete="name" maxlength="100" required')}${field('email', 'Email', 'email', 'autocomplete="email" maxlength="200" required')}${field('site', 'Website', 'text', 'inputmode="url" autocomplete="url" maxlength="200" required')}
<div class="field"><label for="message">What would you like to be found for? <span class="soft">(optional)</span></label><textarea id="message" name="message" maxlength="2000">${esc(ask.form.message ?? '')}</textarea></div>
<div class="trap" aria-hidden="true"><label for="company">Leave this empty</label><input type="text" id="company" name="company" tabindex="-1" autocomplete="off"></div>
<button class="main" data-busy="Sending">Send</button><p class="soft small" style="margin-top:12px">Used only to answer you. <a href="/privacy">How your details are kept</a></p></form>`}</section>`;
  return siteLayout(site, `Why isn’t Google showing your website? | ${site.name}`, 'A plain-language check of what may keep a website from showing in Google, with the evidence for every point and no promises about rankings.', body, '/', origin);
}

export function privacyPage(site: Website, origin: string): string {
  return siteLayout(site, `Privacy | ${site.name}`, `How ${site.name} keeps the details you send.`, `<article class="text"><h1>Privacy</h1>
<h2>Who is responsible</h2><p>${esc(site.name)}, <a href="mailto:${esc(site.email)}">${esc(site.email)}</a>.</p>
<h2>What the form keeps</h2><p>Your name, email address, website and message. They are used to answer you and to prepare a check you ask for. They are not sold, and not used for advertising.</p>
<h2>How long</h2><p>An enquiry is removed after a year at the latest, or sooner when you ask.</p>
<h2>Where</h2><p>On the server or hosting service that runs this website. The company that runs it processes the data for us.</p>
<h2>Cookies</h2><p>Visiting these pages sets no cookies, and nothing here follows you. Logging in as a client sets one cookie that is needed to stay logged in.</p>
<h2>Too many wrong passwords</h2><p>To slow down guessing, a scrambled form of the internet address is kept after a wrong password.</p>
<h2>Your rights</h2><p>You can ask to see, correct or delete what is kept about you, and you can complain to the data protection authority of your country.</p></article>`, '/privacy', origin);
}

export const FAVICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0b6b57"/><path d="M7 12h18M7 20h11" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><circle cx="24" cy="20" r="2.6" fill="#e39a6b"/></svg>';
