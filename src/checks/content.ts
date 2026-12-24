import { THRESHOLDS } from '../config.ts';
import { isUtilityPage } from '../crawl/url.ts';
import type { Finding } from '../types.ts';
import { list, notChecked, passed, plural, problem, type Check, type Context, type ReadPage } from './context.ts';
import { asTyped, containsAll, keywords } from './words.ts';

/** Pages Google could show: readable content, not hidden, and not a copy of another address. */
function searchable(ctx: Context): ReadPage[] {
  return ctx.content.filter((p) => {
    const canonical = p.data.canonicals[0];
    const elsewhere = canonical && URL.canParse(canonical) && ctx.resolve(canonical) !== p.url && ctx.pageAt(canonical) !== undefined;
    return !p.data.noindex.length && !elsewhere;
  });
}

const NOTHING = 'No page content could be read.';

function duplicates(pages: ReadPage[], value: (p: ReadPage) => string | null): [string, ReadPage[]][] {
  const groups = new Map<string, ReadPage[]>();
  for (const page of pages) {
    const text = value(page);
    if (text) groups.set(text.toLowerCase(), [...(groups.get(text.toLowerCase()) ?? []), page]);
  }
  return [...groups.values()].filter((g) => g.length > 1).map((g) => [value(g[0]!)!, g]);
}

export const titles: Check = {
  id: 'titles',
  title: 'Page titles',
  run(ctx) {
    const pages = searchable(ctx);
    if (!pages.length) return [notChecked(this.id, ctx.site, NOTHING)];
    const out: Finding[] = [];
    for (const page of pages) {
      const title = page.data.title;
      if (!title) {
        out.push(problem(this.id, page.url, page === ctx.home ? 'high' : 'medium', 'high', 'This page has no title. The title is usually the clickable line in Google.', 'No <title> text in the HTML'));
      } else if (/^(?:home|homepage|home page|untitled|index|welcome|new page)$/i.test(title)) {
        out.push(problem(this.id, page.url, 'medium', 'high', 'The title does not say what the page is about.', `Title: "${title}"`));
      } else if ([...title].length > THRESHOLDS.titleMaxChars) {
        out.push(problem(this.id, page.url, 'low', 'medium', 'The title is long, so Google may cut it off.', `${[...title].length} characters: "${title}"`));
      }
    }
    for (const [title, group] of duplicates(pages, (p) => p.data.title)) {
      out.push(problem(this.id, group[0]!.url, 'medium', 'high', 'Several pages share the same title, so Google cannot easily tell them apart.', `"${title}" on ${list(group.map((p) => p.url))}`));
    }
    return out.length ? out : [passed(this.id, ctx.site, 'Every page has its own clear title.', `Checked ${plural(pages.length, 'page')}`)];
  },
};

export const descriptions: Check = {
  id: 'descriptions',
  title: 'Meta descriptions',
  run(ctx) {
    const pages = searchable(ctx);
    if (!pages.length) return [notChecked(this.id, ctx.site, NOTHING)];
    const out: Finding[] = [];
    const missing = pages.filter((p) => !p.data.description);
    if (missing.length) {
      out.push(problem(this.id, ctx.site, 'low', 'high', 'Some pages have no description. This does not affect ranking, but a good one can win more clicks.', `${plural(missing.length, 'page')}: ${list(missing.map((p) => p.url))}`));
    }
    for (const [text, group] of duplicates(pages, (p) => p.data.description)) {
      out.push(problem(this.id, group[0]!.url, 'low', 'high', 'Several pages share the same description.', `"${text.slice(0, 120)}" on ${list(group.map((p) => p.url))}`));
    }
    return out.length ? out : [passed(this.id, ctx.site, 'Every page has its own description.', `Checked ${plural(pages.length, 'page')}`)];
  },
};

export const headings: Check = {
  id: 'headings',
  title: 'Main headings',
  run(ctx) {
    const pages = searchable(ctx);
    if (!pages.length) return [notChecked(this.id, ctx.site, NOTHING)];
    const out: Finding[] = [];
    for (const page of pages) {
      const h1 = page.data.headings.filter((h) => h.level === 1);
      if (!h1.some((h) => h.text)) {
        out.push(problem(this.id, page.url, page === ctx.home ? 'medium' : 'low', 'high', 'This page has no main heading that says what it is about.',
          h1.length ? 'The <h1> is empty' : `No <h1>. Other headings: ${list(page.data.headings.map((h) => `"${h.text}"`), 3) || 'none'}`));
      }
    }
    return out.length ? out : [passed(this.id, ctx.site, 'Every page has a main heading.', `Checked ${plural(pages.length, 'page')}`)];
  },
};

export const thinPages: Check = {
  id: 'thin_pages',
  title: 'Pages with little text',
  run(ctx) {
    const pages = searchable(ctx).filter((p) => !isUtilityPage(p.url) && !/\/contact/i.test(p.url));
    if (!pages.length) return [notChecked(this.id, ctx.site, NOTHING)];
    const thin = pages.filter((p) => p.data.words < THRESHOLDS.thinWords);
    if (!thin.length) return [passed(this.id, ctx.site, `Every page has at least ${THRESHOLDS.thinWords} words of its own.`, `Checked ${plural(pages.length, 'page')}`)];
    return thin.map((p) => problem(this.id, p.url, 'low', 'low',
      'This page has little text. Google has no minimum length, so this only matters if the page leaves questions unanswered.', `${plural(p.data.words, 'word')} outside menus, header and footer`));
  },
};

function shingles(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const out = new Set<string>();
  for (let i = 0; i + 4 < words.length; i++) out.add(words.slice(i, i + 5).join(' '));
  return out;
}

function overlap(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const s of a) if (b.has(s)) shared++;
  return shared / (a.size + b.size - shared);
}

export const duplicatePages: Check = {
  id: 'duplicate_pages',
  title: 'Duplicate pages',
  run(ctx) {
    const pages = searchable(ctx);
    if (!pages.length) return [notChecked(this.id, ctx.site, NOTHING)];
    const sets = pages.map((page) => ({ page, set: shingles(page.data.mainText) })).filter((p) => p.set.size >= 30);
    if (sets.length < 2) return [notChecked(this.id, ctx.site, 'Fewer than two pages have enough text to compare.')];
    const out: Finding[] = [];
    const used = new Set<number>();
    for (let i = 0; i < sets.length; i++) {
      if (used.has(i)) continue;
      const copies: string[] = [];
      for (let j = i + 1; j < sets.length; j++) {
        if (used.has(j)) continue;
        const share = overlap(sets[i]!.set, sets[j]!.set);
        if (share < THRESHOLDS.nearDuplicate) continue;
        used.add(j);
        copies.push(`${sets[j]!.page.url} (${Math.floor(share * 100)}% the same)`);
      }
      if (copies.length) {
        out.push(problem(this.id, sets[i]!.page.url, 'medium', 'high', 'Several pages have almost the same text. Google usually shows only one of them.', `Same as ${list(copies)}`));
      }
    }
    return out.length ? out : [passed(this.id, ctx.site, 'No two pages have nearly the same text.', `Compared ${plural(sets.length, 'page')}`)];
  },
};

export const targetSearches: Check = {
  id: 'target_searches',
  title: 'Pages for your target searches',
  run(ctx) {
    if (!ctx.input.targetSearches.length) return [notChecked(this.id, ctx.site, 'No target searches were entered.')];
    const pages = searchable(ctx);
    if (!pages.length) return [notChecked(this.id, ctx.site, NOTHING)];
    return ctx.input.targetSearches.map((search) => {
      const wanted = keywords(search);
      if (!wanted.length) return notChecked(this.id, ctx.site, `"${search}" has no words that can be matched.`);
      const inHeading = pages.find((p) => containsAll(`${p.data.title ?? ''} ${p.data.headings.filter((h) => h.level === 1).map((h) => h.text).join(' ')}`, wanted));
      if (inHeading) return passed(this.id, inHeading.url, `A page is clearly about "${search}".`, `Title: "${inHeading.data.title ?? ''}"`, 'medium');
      const inText = pages.find((p) => containsAll(`${p.data.title ?? ''} ${p.data.text}`, wanted));
      if (inText) {
        return problem(this.id, inText.url, 'medium', 'medium', `"${search}" is mentioned, but no page has it in the title or main heading.`, `All the words (${asTyped(search, wanted)}) appear only in the text of this page`);
      }
      const all = pages.map((p) => `${p.data.title ?? ''} ${p.data.text}`).join(' ');
      const absent = wanted.filter((w) => !containsAll(all, [w]));
      return problem(this.id, ctx.site, 'high', ctx.complete ? 'medium' : 'low', `No page read covers "${search}".`,
        absent.length ? `Not found on ${plural(pages.length, 'page')}: ${asTyped(search, absent)}` : `The words ${asTyped(search, wanted)} never appear together on one page`);
    });
  },
};
