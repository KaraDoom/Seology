import { COMPETITOR_LIMITS, type CrawlLimits } from './config.ts';
import { buildContext, list, notChecked, passed, plural, problem, type Context, type ReadPage } from './checks/context.ts';
import { asTyped, containsAll, keywords } from './checks/words.ts';
import { crawl } from './crawl/crawler.ts';
import { isUtilityPage, sameSite } from './crawl/url.ts';
import type { ClientInput, Finding } from './types.ts';

const SERVICE_DIR = /\/(?:our-)?(?:services?|treatments?|solutions|what-we-do|practice-areas|repairs|installations?)(?:\/|$)/i;
const LOCATION_DIR = /\/(?:our-)?(?:locations?|areas?(?:-(?:we-)?(?:covered?|served?|serve))?|service-areas?|cities|towns|branches)(?:\/|$)/i;

const CONTENT: { name: string; test: RegExp }[] = [
  { name: 'prices', test: /\b(?:pric(?:es?|ing)|costs?|fees|rates)\b/i },
  { name: 'frequently asked questions', test: /\b(?:faqs?|frequently[ -]asked|questions)\b/i },
  { name: 'customer reviews', test: /\b(?:reviews?|testimonials?)\b/i },
  { name: 'examples of past work', test: /\b(?:case[ -]stud(?:y|ies)|portfolio|gallery|projects|our[ -]work)\b/i },
  { name: 'articles or guides', test: /\b(?:blog|guides?|articles?|advice|resources|news)\b/i },
  { name: 'information about the team', test: /\b(?:about(?:[ -]us)?|our[ -](?:team|story)|meet[ -]the[ -]team)\b/i },
];

const MAX_GAPS = 15;

/** Visits the pages that say most about a competitor's offer first. */
function priority(url: string, text: string): number {
  const path = new URL(url).pathname;
  if (path === '/') return 0;
  if (SERVICE_DIR.test(path) || LOCATION_DIR.test(path)) return 1;
  if (CONTENT.some((c) => c.test.test(path) || c.test.test(text))) return 2;
  return isUtilityPage(url) ? 4 : 3;
}

interface Topic {
  phrase: string;
  url: string;
  sure: boolean;
}

const h1 = (page: ReadPage) => page.data.headings.find((h) => h.level === 1 && h.text)?.text;

export function findTopics(ctx: Context): { services: Topic[]; locations: Topic[] } {
  const services: Topic[] = [];
  const locations: Topic[] = [];
  const navText = new Map<string, string>();
  for (const page of ctx.content) {
    for (const link of page.data.links) if (link.inNav && link.text) navText.set(ctx.resolve(link.url), link.text);
  }
  for (const page of ctx.content) {
    const path = new URL(page.url).pathname;
    const name = h1(page) ?? page.data.title ?? '';
    const place = /\b(?:in|across|around) ((?:\p{Lu}[\p{L}'-]+)(?: \p{Lu}[\p{L}'-]+)?)/u.exec(name)?.[1];
    if (LOCATION_DIR.test(path)) {
      const parts = path.split('/').filter(Boolean);
      if (place) locations.push({ phrase: place, url: page.url, sure: true });
      else if (parts.length > 1 && name) locations.push({ phrase: name, url: page.url, sure: false });
    } else if (SERVICE_DIR.test(path)) {
      if (path.split('/').filter(Boolean).length > 1 && name) services.push({ phrase: name, url: page.url, sure: true });
      // An overview page usually names each service in its own heading.
      else for (const h of page.data.headings) if (h.level === 2 || h.level === 3) services.push({ phrase: h.text, url: page.url, sure: false });
    } else if (page !== ctx.home && navText.has(page.url) && !isUtilityPage(page.url)) {
      const text = navText.get(page.url)!;
      const other = /\b(?:home|contact|book|quote|call|careers|jobs|menu)\b/i;
      if (!other.test(text) && !CONTENT.some((c) => c.test.test(`${path} ${text}`))) services.push({ phrase: text, url: page.url, sure: false });
    }
    for (const node of page.data.structuredData.nodes) {
      if (node['@type'] === 'Service' && typeof node.name === 'string') services.push({ phrase: node.name, url: page.url, sure: true });
    }
  }
  return { services, locations };
}

/** Compares one competitor with the client. Both must have been read for a gap to be claimed. */
export function compare(client: Context, rival: Context): Finding[] {
  const kinds = ['competitor_services', 'competitor_locations', 'competitor_content'] as const;
  const { site } = rival;
  if (!client.content.length) return kinds.map((k) => notChecked(k, site, 'No client page could be read, so there is nothing to compare with.'));
  if (!rival.content.length) return kinds.map((k) => notChecked(k, site, `The competitor's site could not be read: ${rival.crawl.stopped ?? 'its pages need JavaScript'}`));

  const out: Finding[] = [];
  const clientPages = client.content.map((p) => `${p.data.title ?? ''} ${p.data.text}`);
  const { services, locations } = findTopics(rival);
  const host = new URL(site).hostname.replace(/^www\./, '').split('.')[0]!.replace(/-/g, '');
  const ignore = new Set(keywords(client.input.city));
  const readNote = `${plural(rival.content.length, 'page')} of the competitor and ${client.content.length} of the client compared`;

  const gaps = (kind: (typeof kinds)[number], topics: Topic[], extraIgnore: string[], message: string, severity: 'medium' | 'low') => {
    if (!topics.length) {
      out.push(notChecked(kind, site, `None could be recognised on ${plural(rival.content.length, 'page')}. Look at the site by hand.`));
      return;
    }
    const seen = new Set<string>();
    const found: Finding[] = [];
    for (const topic of topics) {
      // Leave out the city and the competitor's own name, which the client would never share.
      const words = keywords(topic.phrase).filter((w) => !ignore.has(w) && !extraIgnore.includes(w) && !host.includes(w));
      const key = [...words].sort().join(' ');
      if (!words.length || words.length > 6 || seen.has(key)) continue;
      seen.add(key);
      if (clientPages.some((text) => containsAll(text, words))) continue;
      found.push(problem(kind, topic.url, severity, topic.sure && client.complete ? 'medium' : 'low', message,
        `Competitor: "${topic.phrase}". No client page contains the words: ${asTyped(topic.phrase, words)}`));
    }
    out.push(...found.slice(0, MAX_GAPS));
    if (found.length > MAX_GAPS) out.push(notChecked(kind, site, `${found.length - MAX_GAPS} more possible gaps were left out to keep the list readable.`));
    if (!found.length) out.push(passed(kind, site, 'Nothing was found that the client lacks.', readNote, 'low'));
  };

  gaps('competitor_services', services, [], 'A competitor shows a service that the client\'s site does not mention. Only relevant if the client offers it.', 'medium');
  gaps('competitor_locations', locations, keywords(client.input.businessType), 'A competitor names a place that the client\'s site does not mention. Only relevant if the client works there.', 'low');

  const has = (ctx: Context, test: RegExp) => ctx.content.find((p) => test.test(new URL(p.url).pathname) || p.data.headings.some((h) => test.test(h.text)));
  // For the client, a link or a page not visited also counts, so that a gap is not claimed too easily.
  const clientHints = [...client.crawl.notVisited, ...client.linkedFrom.keys()].map((u) => new URL(u).pathname).join(' ');
  const missing = CONTENT.flatMap(({ name, test }) => {
    const page = has(rival, test);
    if (!page || has(client, test) || test.test(clientHints)) return [];
    return [problem('competitor_content', page.url, 'low', 'low', `A competitor has ${name} and none was found on the client's site.`, `Seen on ${page.url} ("${h1(page) ?? page.data.title ?? ''}")`)];
  });
  out.push(...(missing.length ? missing : [passed('competitor_content', site, 'Nothing was found that the client lacks.', readNote, 'low')]));
  return out;
}

export async function checkCompetitors(
  client: Context, input: ClientInput, limits: CrawlLimits = COMPETITOR_LIMITS, onPage?: (url: string) => void,
): Promise<Finding[]> {
  if (!input.competitors.length) return [notChecked('competitor_content', client.site, 'No competitors were entered.')];
  const out: Finding[] = [];
  for (const [i, url] of input.competitors.entries()) {
    if (sameSite(url, client.site)) {
      out.push(notChecked('competitor_content', url, 'This competitor address is the client\'s own site.'));
      continue;
    }
    // Each competitor gets an equal part of the time that is left.
    const stopAt = limits.stopAt && Date.now() + (limits.stopAt - Date.now()) / (input.competitors.length - i);
    try {
      const rival = buildContext(input, await crawl(url, { limits: { ...limits, ...(stopAt && { stopAt }) }, priority, onPage: (_n, u) => onPage?.(u) }));
      out.push(...compare(client, rival));
      if (rival.crawl.stopped && rival.content.length) out.push(notChecked('competitor_content', url, `Only partly read: ${list([rival.crawl.stopped])}`));
    } catch (err) {
      out.push(notChecked('competitor_content', url, `The competitor scan failed: ${err instanceof Error ? err.message : String(err)}`));
    }
  }
  return out;
}
