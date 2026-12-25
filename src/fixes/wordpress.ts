import { gunzipSync, gzipSync } from 'node:zlib';
import { createTwoFilesPatch } from 'diff';
import { importsPrefix } from '../client.ts';
import { APP_NAME } from '../config.ts';
import { sameAddress } from '../crawl/url.ts';
import type { ScanFile } from '../output.ts';
import type { Store } from '../store.ts';
import type { ClientInput, Finding } from '../types.ts';
import { fixName, type Fix, type Workspace } from './engine.ts';
import { FIELDS, wordless, workingPage, type Changes, type Proposal } from './proposals.ts';

/** Where one client's WordPress login is kept: as a key in .env, or in the hosting settings. */
export const wordpressKey = (id: string) => `WP_${id.toUpperCase().replaceAll('-', '_')}`;

/** "user:application password". WordPress shows the password in groups, but the spaces do not count. */
export function readLogin(text: string | undefined): { user: string; password: string } | null {
  const at = text?.lastIndexOf(':') ?? -1;
  const user = text?.slice(0, at).trim() ?? '';
  const password = text?.slice(at + 1).replace(/\s/g, '') ?? '';
  return at > 0 && /^[\w .@-]{1,60}$/.test(user) && /^[A-Za-z0-9]{16,64}$/.test(password) ? { user, password } : null;
}

const KINDS = ['pages', 'posts'] as const;
const FIELDS_READ = 'id,link,title,content,meta';
/** 500 of each kind. More needs too much time and room. */
const LISTS = 5;
const TITLE_KEYS = ['_yoast_wpseo_title', 'rank_math_title'];
const TEXT_KEYS = ['_yoast_wpseo_metadesc', 'rank_math_description'];

interface Entry {
  /** Such as pages/12. */
  at: string;
  link: string;
  /** What can be read and changed: title, content, and meta fields that WordPress opens for this. */
  parts: Record<string, string>;
}

interface Snapshot {
  entries: Entry[];
  /** True when the login may save any HTML. Without it WordPress removes some code from every text it saves. */
  anyHtml: boolean;
}

interface Answer {
  id: number;
  link: string;
  title: { raw?: string };
  content: { raw?: string };
  meta?: Record<string, unknown> | unknown[];
}

const HREF = /(<a\b(?:[^>"']|"[^"]*"|'[^']*')*?\shref=)(["'])(.*?)\2/gi;
const IMAGE = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const plain = (html: string) => html.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
const attribute = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** What has to be done by hand, and where in WordPress. */
const BY_HAND: Record<string, [title: string, how: string]> = {
  noindex: ['Let Google show this page', 'In WordPress, open Settings, Reading and check that “Discourage search engines from indexing this site” is off. If only some pages are hidden, open the page and look in the box of the SEO plugin.'],
  robots_txt: ['Let Google visit this page', 'WordPress makes robots.txt itself. Look in the settings of the SEO plugin, or for a robots.txt file at the hosting company.'],
  canonical: ['Name this page as its own main version', 'Open the page and look for “canonical URL” in the box of the SEO plugin. Leave it empty to use the page’s own address.'],
  sitemap: ['Correct the sitemap', 'WordPress makes a sitemap at /wp-sitemap.xml, and SEO plugins make their own. Check in the plugin that it is on, then enter its address in Search Console.'],
  headings: ['Give the page a main heading', 'The theme decides which heading is the main one. Ask whoever made the theme.'],
  structured_data: ['Describe the business for search engines', 'Most SEO plugins have a form for the business name, address and phone number. Use only facts that are shown on the site.'],
};

/** Works on a live WordPress site through its own REST API. Changes one approved thing at a time and can put it back. */
export class WordPress implements Workspace {
  #store: Store;
  #key: string;
  #root: string;
  #auth: string;
  #fetch: typeof fetch;
  #snapshot: Promise<Snapshot | null> | null = null;

  constructor(store: Store, id: string, input: ClientInput, outside: typeof fetch = fetch) {
    const login = readLogin(process.env[wordpressKey(id)]);
    if (!login) throw new Error('Connect the WordPress site first.');
    const site = new URL(input.siteUrl);
    if (site.protocol !== 'https:' && site.hostname !== 'localhost') throw new Error('The site does not use HTTPS, so the password would travel openly. Nothing was sent.');
    this.#store = store;
    this.#key = importsPrefix(id).replace(/imports\/$/, 'code/wordpress.gz');
    // A question mark works on every WordPress site, also where /wp-json/ is not set up.
    this.#root = `${site.origin}/?rest_route=/wp/v2/`;
    this.#auth = `Basic ${Buffer.from(`${login.user}:${login.password}`).toString('base64')}`;
    this.#fetch = outside;
  }

  async #ask<T>(path: string, body?: unknown): Promise<T> {
    const res = await this.#fetch(this.#root + path.replace('?', '&'), {
      method: body ? 'POST' : 'GET', headers: { authorization: this.#auth, 'user-agent': APP_NAME, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      // The password must not follow a redirect to another address.
      redirect: 'manual', ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000),
    });
    if (res.status >= 300 && res.status < 400) throw new Error(`The site sends visitors on to ${res.headers.get('location')?.slice(0, 200) ?? 'another address'}. Enter that address as the client’s website.`);
    const answer = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
    if (!res.ok) {
      const hint = res.status === 401 || res.status === 403 ? ' Check the user name and application password, and that the user is an Editor or Administrator. A security plugin can also block this.' : '';
      throw new Error(`WordPress answered HTTP ${res.status}${answer?.message ? ` (${plain(answer.message).slice(0, 200)})` : ''}.${hint}`);
    }
    if (answer === null) throw new Error('The site did not answer like WordPress. Its REST API may be turned off.');
    return answer;
  }

  #load(): Promise<Snapshot | null> {
    return (this.#snapshot ??= this.#store.get(this.#key).then((raw) => raw && (JSON.parse(gunzipSync(raw).toString('utf8')) as Snapshot)));
  }

  async #pages(): Promise<Snapshot> {
    const found = await this.#load();
    if (!found) throw new Error('Read the site first.');
    return found;
  }

  exists = async () => (await this.#load()) !== null;

  #entry(kind: string, p: Answer): Entry {
    const meta = Array.isArray(p.meta) ? {} : (p.meta ?? {});
    return {
      at: `${kind}/${p.id}`, link: p.link,
      parts: {
        ...(p.title.raw !== undefined && { title: p.title.raw }), ...(p.content.raw !== undefined && { content: p.content.raw }),
        ...Object.fromEntries([...TITLE_KEYS, ...TEXT_KEYS].flatMap((k) => (typeof meta[k] === 'string' ? [[k, meta[k]]] : []))),
      },
    };
  }

  /** Reads the published pages and posts. */
  async refresh(): Promise<string> {
    const me = await this.#ask<{ capabilities?: Record<string, boolean> }>('users/me?context=edit&_fields=capabilities');
    if (!me.capabilities?.edit_others_pages) throw new Error('This WordPress user may not edit all pages. Use an Editor or Administrator.');
    const snapshot: Snapshot = { entries: [], anyHtml: me.capabilities.unfiltered_html === true };
    for (const kind of KINDS) {
      for (let page = 1; page <= LISTS; page++) {
        const some = await this.#ask<Answer[]>(`${kind}?context=edit&status=publish&orderby=id&per_page=100&page=${page}&_fields=${FIELDS_READ}`);
        snapshot.entries.push(...some.map((p) => this.#entry(kind, p)));
        if (some.length < 100) break;
      }
    }
    await this.#store.put(this.#key, gzipSync(JSON.stringify(snapshot)));
    this.#snapshot = Promise.resolve(snapshot);
    return '';
  }

  async proposals(scan: ScanFile): Promise<Proposal[]> {
    const { entries, anyHtml } = await this.#pages();
    const home = scan.coverage.site;
    const out: Proposal[] = [];
    const add = (check: string, page: string, title: string, what: string, more: { fields?: Proposal['fields']; blocked?: string | null; make?: Proposal['make'] }) => {
      const key = `${check}:${page}`;
      if (!out.some((p) => p.key === key)) out.push({ key, check, page, title, what, fields: more.fields ?? [], blocked: more.blocked ?? null, make: more.make ?? (() => { throw new Error('This has to be done by hand.'); }) });
    };
    const entryOf = (url: string) => entries.find((e) => sameAddress(e.link, url));
    const set = (entry: Entry, part: string) => (answers: Record<string, string>): Changes => new Map([[`${entry.at}/${part}`, answers.value!]]);
    const MISSING = 'This address is not one of the published pages or posts that WordPress lists. It may be made by the theme or a plugin.';
    const words = wordless(scan);

    for (const p of words.titles) {
      const entry = entryOf(p.url);
      const name = p.title ? `Change the title “${p.title}”` : 'Add a title';
      const own = TITLE_KEYS.find((k) => k in (entry?.parts ?? {}));
      // Without a plugin field the page's own name is used, and only where it really is the start of the title.
      const byName = entry?.parts.title && !sameAddress(p.url, home) && p.title?.startsWith(plain(entry.parts.title));
      if (!entry) add('titles', p.url, name, '', { blocked: MISSING });
      else if (own) add('titles', p.url, name, 'Sets the title in the SEO plugin. The heading on the page stays the same.', { fields: [FIELDS.title], make: set(entry, own) });
      else if (byName) add('titles', p.url, name, 'Changes the name of the page. On most themes the main heading changes too, and the menu can.', { fields: [FIELDS.title], make: set(entry, 'title') });
      else add('titles', p.url, name, '', { blocked: 'An SEO plugin or the theme writes this title, and WordPress does not open that field to other programs. Change it in the box of the SEO plugin below the page.' });
    }
    for (const p of words.descriptions) {
      const entry = entryOf(p.url);
      const own = TEXT_KEYS.find((k) => k in (entry?.parts ?? {}));
      add('descriptions', p.url, p.description ? 'Change the shared description' : 'Add a description', 'Sets the description in the SEO plugin.',
        entry && own ? { fields: [FIELDS.description], make: set(entry, own) }
          : { blocked: entry ? 'WordPress has no field for this by itself, and no SEO plugin opened one to other programs here. Change it in the box of the SEO plugin below the page.' : MISSING });
    }

    const NO_HTML = 'This user may not save every kind of HTML, so WordPress could remove other code from the page while saving. Use an Administrator.';
    const problems = (check: string): Finding[] => scan.findings.filter((f) => f.status === 'problem' && f.check === check);
    for (const f of problems('broken_links')) {
      const hit = (href: string, from: Entry) => URL.canParse(plain(href), from.link) && !new URL(plain(href), from.link).hash && sameAddress(new URL(plain(href), from.link).href, f.url);
      const places = entries.filter((e) => [...(e.parts.content ?? '').matchAll(HREF)].some((m) => hit(m[3]!, e)));
      add('broken_links', f.url, 'Replace a broken link', `Changes the link on ${places.map((e) => new URL(e.link).pathname).join(', ')}.`, {
        fields: [FIELDS.link],
        blocked: !places.length ? 'The link was not found in the text of a page or post. Look in the menus, widgets and page builder.' : anyHtml ? null : NO_HTML,
        make: (answers) => {
          const to = attribute(workingPage(answers.value!, scan));
          return new Map(places.map((e) => [`${e.at}/content`, e.parts.content!.replace(HREF, (all, start: string, quote: string, href: string) => (hit(href, e) ? `${start}${quote}${to}${quote}` : all))]));
        },
      });
    }
    if (problems('image_alt').length) {
      const bare = (e: Entry) => [...(e.parts.content ?? '').matchAll(IMAGE)].filter((m) => !/\salt\s*=/i.test(m[0]));
      const images = entries.flatMap((e) => bare(e).map((m) => ({ e, at: m.index, src: /\ssrc=(["'])(.*?)\1/i.exec(m[0])?.[2] ?? 'image without address' }))).slice(0, 50);
      add('image_alt', home, 'Describe images', 'Adds the descriptions you enter. Images you leave empty are not changed.', {
        fields: images.map((img, i) => ({ name: `image${i}`, label: plain(img.src), hint: `On ${new URL(img.e.link).pathname}. Say what the image shows in a few words.`, required: false })),
        blocked: !images.length ? 'No image without a description was found in the text of a page or post. Look in the theme and the page builder.' : anyHtml ? null : NO_HTML,
        make: (answers) => {
          const filled = images.flatMap((img, i) => (answers[`image${i}`] ? [{ ...img, text: answers[`image${i}`]! }] : []));
          if (!filled.length) throw new Error('Describe at least one image.');
          return new Map([...Map.groupBy(filled, (f) => f.e)].map(([e, all]) => {
            let text = e.parts.content!;
            for (const f of all.toSorted((a, b) => b.at - a.at)) text = `${text.slice(0, f.at + 4)} alt="${attribute(f.text)}"${text.slice(f.at + 4)}`;
            return [`${e.at}/content`, text];
          }));
        },
      });
    }
    for (const [check, [title, how]] of Object.entries(BY_HAND)) {
      for (const f of problems(check).filter((x) => x.severity !== 'low' || !['robots_txt', 'canonical'].includes(check))) add(check, f.url, title, '', { blocked: how });
    }
    return out;
  }

  async make(proposal: Proposal, answers: Record<string, string>, log: (line: string) => void): Promise<Fix> {
    if (proposal.blocked) throw new Error(proposal.blocked);
    const { entries } = await this.#pages();
    const now = (key: string) => {
      const cut = key.lastIndexOf('/');
      return entries.find((e) => e.at === key.slice(0, cut))!.parts[key.slice(cut + 1)] ?? '';
    };
    const changes = [...proposal.make(answers)].filter(([key, next]) => now(key) !== next);
    if (!changes.length) throw new Error('This fix changes nothing. The site may already have it: read the site and scan it again.');
    log(`Prepared ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`);
    return {
      live: true, name: fixName(proposal), key: proposal.key, check: proposal.check, title: proposal.title, page: proposal.page, branch: '', base: '', commit: '',
      files: changes.map(([key]) => key), diff: changes.map(([key, next]) => createTwoFilesPatch(`before/${key}`, `after/${key}`, now(key), next)).join('\n'),
      changes: Object.fromEntries(changes), before: Object.fromEntries(changes.map(([key]) => [key, now(key)])),
      checks: [], createdAt: new Date().toISOString(), pullRequest: null,
    };
  }

  async #read(key: string): Promise<string> {
    const [kind = '', id = '', part = ''] = key.split('/');
    return this.#entry(kind, await this.#ask<Answer>(`${kind}/${id}?context=edit&_fields=${FIELDS_READ}`)).parts[part] ?? '';
  }

  /** Changes each part from one known state to another. If one fails, those already done are put back. */
  async #write(from: Record<string, string>, to: Record<string, string>): Promise<void> {
    for (const [key, text] of Object.entries(from)) {
      if (!same(await this.#read(key), text)) throw new Error('The page was changed in WordPress after you saw this. Nothing was sent. Read the site and make the fix again.');
    }
    const save = async (key: string, text: string) => {
      const [kind = '', id = '', part = ''] = key.split('/');
      await this.#ask(`${kind}/${id}`, part === 'title' || part === 'content' ? { [part]: text } : { meta: { [part]: text } });
      if (!same(await this.#read(key), text)) throw new Error('WordPress did not keep the text as it was sent.');
    };
    const done: string[] = [];
    for (const [key, text] of Object.entries(to)) {
      done.push(key);
      try {
        await save(key, text);
      } catch (err) {
        const stuck: string[] = [];
        for (const k of done.reverse()) await save(k, from[k]!).catch(() => stuck.push(k));
        throw new Error(`${err instanceof Error ? err.message : String(err)} ${stuck.length ? `Could not put back ${stuck.join(', ')}. Open the page in WordPress and restore it from its revisions.` : 'What was there before has been put back.'}`);
      }
    }
  }

  /** Changes the live site, once you approved exactly this change. */
  async send(fix: Fix): Promise<NonNullable<Fix['pullRequest']>> {
    if (!fix.live || !fix.changes || !fix.before) throw new Error('This fix was made for a code repository.');
    await this.#write(fix.before, fix.changes);
    return { url: fix.page, opened: true, at: new Date().toISOString() };
  }

  async undo(fix: Fix): Promise<void> {
    if (!fix.live || !fix.changes || !fix.before) throw new Error('This fix was made for a code repository.');
    await this.#write(fix.changes, fix.before);
  }

  drop = async () => {};
}

/** WordPress writes & as &amp; for some users, which means the same. */
const same = (a: string, b: string) => a === b || a.replaceAll('&amp;', '&') === b.replaceAll('&amp;', '&');
