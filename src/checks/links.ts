import { THRESHOLDS } from '../config.ts';
import { sameSite } from '../crawl/url.ts';
import type { Finding } from '../types.ts';
import { list, notChecked, passed, plural, problem, type Check } from './context.ts';

export const statusCodes: Check = {
  id: 'status_codes',
  title: 'Pages that do not load',
  run({ crawl, site }) {
    const out: Finding[] = [];
    let answered = 0;
    for (const page of crawl.pages) {
      if (page.unreadable) {
        out.push(notChecked(this.id, page.url, `The page could not be read: ${page.unreadable}`));
        continue;
      }
      answered++;
      if (page.status === 200) continue;
      const start = page.url === crawl.homeUrl;
      const server = page.status! >= 500;
      out.push(problem(this.id, page.url, start ? 'critical' : server ? 'high' : 'medium', 'high',
        start ? 'The start page does not load.' : server ? 'This page gives a server error.' : 'This page does not exist, but the site still points to it.',
        `HTTP ${page.status}`));
    }
    if (!answered && !out.length) return [notChecked(this.id, site, crawl.stopped ?? 'No page was visited.')];
    if (answered && !out.some((f) => f.status === 'problem')) {
      out.push(passed(this.id, site, 'Every page that answered loads correctly.', `${plural(answered, 'page')} answered HTTP 200`));
    }
    return out;
  },
};

export const redirects: Check = {
  id: 'redirects',
  title: 'Redirects',
  run(ctx) {
    const { crawl, site } = ctx;
    if (!crawl.redirects.length && !crawl.pages.some((p) => !p.unreadable)) return [notChecked(this.id, site, crawl.stopped ?? 'No page was visited.')];
    const out: Finding[] = [];
    const linked: string[] = [];
    for (const r of crawl.redirects) {
      const path = [...r.hops.map((h) => `${h.url} (${h.status})`), r.to ?? r.hops.at(-1)!.to].join(' -> ');
      const start = r.from === crawl.startUrl;
      if (r.problem === 'loop' || r.problem === 'too_many') {
        out.push(problem(this.id, r.from, start ? 'critical' : 'high', 'high', 'This address keeps redirecting and never reaches a page.', path));
      } else if (r.problem === 'offsite') {
        out.push(problem(this.id, r.from, start ? 'high' : 'low', 'high', 'This address sends visitors to another domain. Check whether that is on purpose.', path));
      } else if (r.hops.length > 1) {
        out.push(problem(this.id, r.from, 'low', 'high', 'This address redirects more than once before reaching the page.', path));
      }
      if (r.to && r.hops.some((h) => h.status === 302 || h.status === 303 || h.status === 307)) {
        out.push(problem(this.id, r.from, 'low', 'medium', 'This redirect is marked temporary. If the move is permanent, it should say so.', path));
      }
      if (r.to && ctx.linkedFrom.has(r.from)) linked.push(r.from);
    }
    if (linked.length) {
      out.push(problem(this.id, site, 'low', 'high', 'Some links on the site use old addresses that redirect. Linking straight to the final page is cleaner.', list(linked)));
    }
    return out.length ? out : [passed(this.id, site, 'No redirect problems were found.', `${plural(crawl.redirects.length, 'redirect')} seen`)];
  },
};

export const brokenLinks: Check = {
  id: 'broken_links',
  title: 'Broken links within the site',
  run(ctx) {
    if (!ctx.read.length) return [notChecked(this.id, ctx.site, 'No page could be read.')];
    const out: Finding[] = [];
    let tested = 0;
    const untested: string[] = [];
    const files = new Map(ctx.crawl.files.map((f) => [f.url, f.status]));
    for (const [url, from] of ctx.linkedFrom) {
      const page = ctx.pageAt(url);
      const status = page && !page.unreadable ? page.status : files.get(url);
      if (status === undefined || status === null) {
        if (!ctx.crawl.redirects.some((r) => r.from === url)) untested.push(url);
        continue;
      }
      tested++;
      if (status === 404 || status === 410 || status >= 500) {
        out.push(problem(this.id, url, status >= 500 ? 'high' : 'medium', 'high', 'Links on the site lead to a page that does not work.', `HTTP ${status}, linked from ${list(from)}`));
      }
    }
    if (!out.length && tested) out.push(passed(this.id, ctx.site, 'Every internal link that was followed works.', `${plural(tested, 'different link')} followed`));
    if (untested.length) out.push(notChecked(this.id, ctx.site, `${plural(untested.length, 'internal link')} not followed (page limit, robots.txt, file type or no answer): ${list(untested)}`));
    if (!out.length) out.push(notChecked(this.id, ctx.site, 'No internal links were found to follow.'));
    return out;
  },
};

export const internalLinks: Check = {
  id: 'internal_links',
  title: 'Internal linking',
  run(ctx) {
    const { crawl, home, site, read } = ctx;
    if (!home) return [notChecked(this.id, site, 'The start page could not be read.')];
    // Shortest number of clicks from the start page.
    const depth = new Map([[home.url, 0]]);
    const queue = [home];
    const pages = new Map(read.map((p) => [p.url, p]));
    for (const page of queue) {
      for (const link of page.data.links) {
        if (!sameSite(link.url, site)) continue;
        const to = ctx.resolve(link.url);
        const next = pages.get(to);
        if (!next || depth.has(to)) continue;
        depth.set(to, depth.get(page.url)! + 1);
        queue.push(next);
      }
    }
    const out: Finding[] = [];
    const wanted = read.filter((p) => !p.data.noindex.length);
    if (!ctx.complete) {
      out.push(notChecked(this.id, site, 'Pages without any links to them: not every page could be read, so a link could have been missed.'));
    } else {
      for (const page of wanted.filter((p) => !depth.has(p.url))) {
        out.push(problem(this.id, page.url, 'medium', 'high', 'No path of links leads from the start page to this page, so visitors and Google can miss it.', 'Found only in the sitemap or on other unlinked pages'));
      }
    }
    const deep = wanted.filter((p) => (depth.get(p.url) ?? 0) > THRESHOLDS.deepClicks);
    if (deep.length) {
      out.push(problem(this.id, site, 'low', ctx.complete ? 'high' : 'low', `Some pages are more than ${THRESHOLDS.deepClicks} clicks from the start page.`, list(deep.map((p) => `${p.url} (${depth.get(p.url)} clicks)`))));
    }
    if (!out.length) out.push(passed(this.id, site, 'Every page can be reached by links within a few clicks.', `${plural(wanted.length, 'page')}, at most ${Math.max(...depth.values())} clicks away`));
    if (crawl.pages.length === 1 && out[0]!.status === 'passed') return [notChecked(this.id, site, 'Only one page was found, so there is no linking to judge.')];
    return out;
  },
};
