import parseRobots from 'robots-parser';
import { isUtilityPage, sameAddress, sameSite } from '../crawl/url.ts';
import type { ScanFile, ScannedPage } from '../output.ts';
import type { Finding } from '../types.ts';
import { applyEdits, attribute, elements, hasSpread, insertIntoPage, jsxValue, parseCode, plainText, promoteHeading, removeNoindex, setMetadata, tagName, walk } from './code.ts';
import type { NextSite } from './next.ts';

const robotsParser = parseRobots as unknown as (url: string, text: string) => { getMatchingLineNumber(url: string, ua?: string): number };

export interface Field {
  name: string;
  label: string;
  hint: string;
  required: boolean;
}

/** New file contents by path. */
export type Changes = Map<string, string>;

/** One fix that can be made for you to choose. */
export interface Proposal {
  key: string;
  check: string;
  title: string;
  page: string;
  /** What will change, in plain words. */
  what: string;
  /** Facts only you can give. Nothing is ever made up. */
  fields: Field[];
  /** Why it cannot be done automatically. */
  blocked: string | null;
  /** Makes the change. Throws with a clear reason when it cannot. */
  make(answers: Record<string, string>): Changes;
}

const TITLE_FIELD: Field = { name: 'value', label: 'New title', hint: 'Name the service and, where it fits, the place. About 60 characters or fewer.', required: true };
const TEXT_FIELD: Field = { name: 'value', label: 'Description', hint: 'One or two true sentences about this page, up to about 155 characters.', required: true };
const LINK_FIELD: Field = { name: 'value', label: 'Correct address', hint: 'A working page on this site, such as /contact', required: true };
export const FIELDS = { title: TITLE_FIELD, description: TEXT_FIELD, link: LINK_FIELD };

/** Pages that need another title or description, whoever builds the site. */
export function wordless(scan: ScanFile): { titles: ScannedPage[]; descriptions: ScannedPage[] } {
  const shown = scan.pages.filter((p) => p.status === 200 && p.words !== null && p.noindex === false);
  const found = (check: string) => scan.findings.filter((f) => f.status === 'problem' && f.check === check);
  const twice = (value: string | null, of: (p: ScannedPage) => string | null) => value !== null && shown.filter((p) => of(p)?.toLowerCase() === value.toLowerCase()).length > 1;
  const flagged = new Set(found('titles').map((f) => f.url));
  return {
    titles: shown.filter((x) => flagged.has(x.url) || twice(x.title, (y) => y.title)),
    descriptions: found('descriptions').length ? shown.filter((x) => !isUtilityPage(x.url) && (!x.description || twice(x.description, (y) => y.description))) : [],
  };
}

/** The new target of a broken link: a page on this site that worked in the last scan. */
export function workingPage(to: string, scan: ScanFile): string {
  const home = scan.coverage.site;
  if (!to.startsWith('/') || to.startsWith('//')) throw new Error('Enter an address on this site that starts with /.');
  if (!scan.pages.some((p) => p.status === 200 && URL.canParse(to, home) && sameAddress(p.url, new URL(to, home).href))) throw new Error(`${to} is not a working page in the last scan. Choose a page that works.`);
  return to;
}

const GENERATED = (file: string) => `${file} makes this file with code, so it needs a developer.`;

export function propose(site: NextSite, scan: ScanFile): Proposal[] {
  const out: Proposal[] = [];
  const problems = Map.groupBy(scan.findings.filter((f) => f.status === 'problem'), (f) => f.check);
  const of = (check: string): Finding[] => problems.get(check) ?? [];
  const home = scan.coverage.site;
  const shown = scan.pages.filter((p) => p.status === 200 && p.words !== null && p.noindex === false);

  const add = (check: string, page: string, title: string, what: string, make: Proposal['make'], more: { fields?: Field[]; blocked?: string | null } = {}) => {
    const key = `${check}:${page}`;
    if (out.some((p) => p.key === key)) return;
    out.push({ key, check, page, title, what, fields: more.fields ?? [], blocked: more.blocked ?? null, make });
  };
  const never = (): Changes => {
    throw new Error('This fix cannot be made automatically.');
  };

  /** A fix that sets one metadata value on one page. */
  const meta = (check: string, page: string, title: string, keys: [string] | [string, string], field: Field | null, what: string, fixed?: string) => {
    const route = site.route(page);
    const blocked = !route ? 'No file for this page was found in the repository.'
      : route.dynamic ? `${route.file} serves many pages, so this needs a developer.`
        : route.router === 'pages' ? 'This site uses the older Pages Router. Version 1 changes titles, descriptions and canonicals only in the App Router.'
          : null;
    const trial = blocked || !route ? null : setMetadata(site.read(route.file), route.file, keys, 'x');
    const reason = blocked ?? (trial && 'reason' in trial ? trial.reason : null);
    if (reason || !route) return add(check, page, title, what, never, { blocked: reason, fields: [] });
    add(check, page, title, `${what} File: ${route.file}`, (answers) => {
      const value = fixed ?? answers[field!.name]!;
      const done = setMetadata(site.read(route.file), route.file, keys, value);
      if ('reason' in done) throw new Error(done.reason);
      return new Map([[route.file, done.source]]);
    }, { fields: field ? [field] : [] });
  };

  // Pages hidden from Google
  for (const f of of('noindex')) {
    const route = site.route(f.url);
    const where = route?.router === 'app' && !route.dynamic ? [route.file, ...site.layouts(route.file)] : [];
    const file = where.find((w) => removeNoindex(site.read(w), w) !== null);
    if (!file) {
      add('noindex', f.url, 'Let Google show this page', '', never, { blocked: 'The noindex instruction was not found in this page’s metadata. It may be set in the hosting, next.config or middleware.' });
    } else {
      const shared = file === route!.file ? '' : ' This file is shared, so every page below it changes too.';
      add('noindex', f.url, 'Let Google show this page', `Removes the noindex setting. File: ${file}.${shared}`, () => new Map([[file, removeNoindex(site.read(file), file)!]]));
    }
  }

  // robots.txt
  const blocked = of('robots_txt').filter((f) => f.severity !== 'low' && !/server error/.test(f.message));
  if (blocked.length) {
    const generated = site.generated('robots');
    const file = 'public/robots.txt';
    const rule = (url: string) => robotsParser(new URL('/robots.txt', home).href, site.read(file)).getMatchingLineNumber(url, 'Googlebot');
    for (const f of blocked) {
      const line = !generated && site.has(file) ? rule(f.url) : -1;
      const text = line > 0 ? site.read(file).split(/\r?\n/)[line - 1]!.trim() : '';
      add('robots_txt', f.url, 'Let Google visit this page', `Removes the line “${text}” from ${file}. That also opens every other address the line covers.`, () => {
        const lines = site.read(file).split('\n');
        lines.splice(rule(f.url) - 1, 1);
        return new Map([[file, lines.join('\n')]]);
      }, { blocked: generated ? GENERATED(generated) : line > 0 ? null : 'The rule was not found in public/robots.txt.' });
    }
  }

  // Canonicals
  for (const f of of('canonical').filter((x) => x.severity !== 'low')) {
    meta('canonical', f.url, 'Name this page as its own main version', ['alternates', 'canonical'], null, `Sets the canonical address to ${f.url}.`, f.url);
  }

  // Titles and descriptions
  const { titles, descriptions } = wordless(scan);
  for (const p of titles) meta('titles', p.url, p.title ? `Change the title “${p.title}”` : 'Add a title', ['title'], FIELDS.title, 'Sets the title you enter.');
  for (const p of descriptions) meta('descriptions', p.url, p.description ? 'Change the shared description' : 'Add a description', ['description'], FIELDS.description, 'Sets the description you enter.');

  // Main headings
  for (const f of of('headings')) {
    const route = site.route(f.url);
    const done = route && !route.dynamic ? promoteHeading(site.read(route.file), route.file) : null;
    add('headings', f.url, 'Give the page a main heading', done ? `Turns the first heading, “${done.text.slice(0, 80)}”, into the main heading. The words stay the same, but its size may change. File: ${route!.file}` : '',
      () => new Map([[route!.file, done!.source]]),
      { blocked: done ? null : !route ? 'No file for this page was found in the repository.' : route.dynamic ? `${route.file} serves many pages, so this needs a developer.` : 'The page file has no heading of its own to turn into the main heading.' });
  }

  // Broken links
  for (const f of of('broken_links')) {
    const places = linksTo(site, f.url, home);
    add('broken_links', f.url, 'Replace a broken link', `Changes ${places.length === 1 ? 'the link' : `${places.length} links`} in ${[...new Set(places.map((p) => p.file))].join(', ')}.`, (answers) => {
      const to = workingPage(answers.value!, scan);
      return new Map([...Map.groupBy(linksTo(site, f.url, home), (p) => p.file)].map(([file, all]) =>
        [file, applyEdits(site.read(file), all.map((p) => ({ start: p.start, end: p.end, text: JSON.stringify(to) })), file)]));
    }, {
      fields: [FIELDS.link],
      blocked: places.length ? null : 'The link was not found as plain text in the code. It may come from a content system.',
    });
  }

  // Image descriptions
  if (of('image_alt').length) {
    const images = undescribed(site);
    add('image_alt', home, 'Describe images', 'Adds the descriptions you enter. Images you leave empty are not changed.', (answers) => {
      const filled = undescribed(site).flatMap((img, i) => (answers[`image${i}`] ? [{ ...img, text: answers[`image${i}`]! }] : []));
      if (!filled.length) throw new Error('Describe at least one image.');
      return new Map([...Map.groupBy(filled, (i) => i.file)].map(([file, all]) => [file, applyEdits(site.read(file), all.map((i) => ({ start: i.at, end: i.at, text: ` alt=${jsxValue(i.text)}` })), file)]));
    }, {
      fields: images.map((img, i) => ({ name: `image${i}`, label: img.src, hint: `In ${img.file}. Say what the image shows in a few words.`, required: false })),
      blocked: images.length ? null : 'No image without a description was found in the code. The images may come from a content system.',
    });
  }

  // Sitemap
  if (of('sitemap').some((f) => !/could not be read|another domain/.test(f.message))) {
    const file = 'public/sitemap.xml';
    const generated = site.generated('sitemap');
    const wanted = shown.filter((p) => !new URL(p.url).search && !isUtilityPage(p.url) && sameSite(p.url, home) && (!p.canonicals[0] || p.canonicals[0] === p.url)).map((p) => p.url);
    const partial = scan.coverage.knownPagesNotVisited.length > 0 || scan.coverage.stoppedEarly !== null;
    add('sitemap', home, site.has(file) ? 'Correct the sitemap' : 'Add a sitemap', `Lists the ${wanted.length} pages that work and may be shown. File: ${file}`, () => {
      const changes: Changes = new Map([[file, sitemapXml(wanted)]]);
      const robots = 'public/robots.txt';
      const line = `Sitemap: ${new URL('/sitemap.xml', home).href}`;
      if (!site.generated('robots')) {
        const now = site.has(robots) ? site.read(robots) : 'User-agent: *\nAllow: /\n';
        if (!/^sitemap:/im.test(now)) changes.set(robots, `${now.trimEnd()}\n\n${line}\n`);
      }
      return changes;
    }, { blocked: generated ? GENERATED(generated) : partial ? 'The last scan did not cover the whole site, so a sitemap made from it would leave pages out.' : null });
  }

  // Structured data
  if (of('structured_data').some((f) => /does not describe the business/.test(f.message))) {
    const route = site.route(home);
    const script = (facts: object) => `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ${JSON.stringify(JSON.stringify(facts).replaceAll('<', '\\u003c'))} }} />`;
    const possible = route && !route.dynamic && insertIntoPage(site.read(route.file), route.file, script({})) !== null;
    const field = (name: string, label: string, hint: string, required = false): Field => ({ name, label, hint, required });
    add('structured_data', home, 'Describe the business for search engines', `Adds the facts you enter to the start page. File: ${route?.file ?? ''}`, (a) => {
      const kind = a.kind || 'LocalBusiness';
      if (!/^[A-Z][A-Za-z]+$/.test(kind)) throw new Error('The kind of business is one word from schema.org, such as Plumber.');
      const address = Object.fromEntries(Object.entries({ streetAddress: a.street, addressLocality: a.town, postalCode: a.postcode, addressCountry: a.country }).filter(([, v]) => v));
      const facts = {
        '@context': 'https://schema.org', '@type': kind, name: a.name, url: home,
        ...(a.phone && { telephone: a.phone }), ...(Object.keys(address).length && { address: { '@type': 'PostalAddress', ...address } }),
      };
      return new Map([[route!.file, insertIntoPage(site.read(route!.file), route!.file, script(facts))!]]);
    }, {
      blocked: possible ? null : 'The start page is built in a way that this tool cannot change safely.',
      fields: [
        field('name', 'Business name', 'Exactly as customers know it.', true), field('kind', 'Kind of business', 'A schema.org type such as Plumber, Dentist or Restaurant. Empty means LocalBusiness.'),
        field('phone', 'Phone', 'With country code, as shown on the site.'), field('street', 'Street and number', 'Leave empty if the business does not show an address.'),
        field('town', 'Town', ''), field('postcode', 'Postcode', ''), field('country', 'Country code', 'Two letters, such as GB, US or IN.'),
      ],
    });
  }
  return out;
}

const xml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sitemapXml = (urls: string[]) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${xml(u)}</loc></url>`).join('\n')}\n</urlset>\n`;

/** Files that cannot be parsed are skipped: they are not changed either. */
function* trees(site: NextSite) {
  for (const file of site.sources()) {
    try {
      yield { file, tree: parseCode(site.read(file), file) };
    } catch {
      continue;
    }
  }
}

function linksTo(site: NextSite, url: string, home: string): { file: string; start: number; end: number }[] {
  const hit = (text: string | null) => text !== null && /^(?:\/(?!\/)|https?:\/\/)/.test(text) && URL.canParse(text, home) && !new URL(text, home).hash && sameAddress(new URL(text, home).href, url);
  const out: { file: string; start: number; end: number }[] = [];
  for (const { file, tree } of trees(site)) {
    for (const node of walk(tree)) {
      const isAttribute = node.type === 'JSXAttribute' && (node.name as { name: unknown }).name === 'href';
      const isProperty = node.type === 'ObjectProperty' && /^(?:href|url|link|to|path)$/.test(String((node.key as { name?: unknown; value?: unknown }).name ?? (node.key as { value?: unknown }).value));
      if (!isAttribute && !isProperty) continue;
      const value = node.value as Parameters<typeof plainText>[0];
      if (!value || !hit(plainText(value))) continue;
      const inside = value.type === 'JSXExpressionContainer' ? (value.expression as { start: number; end: number }) : value;
      out.push({ file, start: inside.start, end: inside.end });
    }
  }
  return out;
}

function undescribed(site: NextSite): { file: string; src: string; at: number }[] {
  const out: { file: string; src: string; at: number }[] = [];
  for (const { file, tree } of trees(site)) {
    if (!/\.(?:tsx|jsx|js)$/.test(file)) continue;
    for (const element of elements(tree)) {
      const tag = tagName(element);
      if ((tag !== 'img' && tag !== 'Image') || attribute(element, 'alt') || hasSpread(element)) continue;
      const src = attribute(element, 'src')?.value as { start: number; end: number; type: string } | undefined;
      const name = (element.openingElement as { name: { end: number } }).name;
      out.push({ file, at: name.end, src: plainText(src as never) ?? (src ? site.read(file).slice(src.start, src.end) : 'image without address') });
    }
  }
  return out.slice(0, 50);
}
