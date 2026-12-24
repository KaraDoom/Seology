import { isUtilityPage, sameAddress, sameSite } from '../crawl/url.ts';
import type { Finding } from '../types.ts';
import { list, notChecked, passed, plural, problem, type Check } from './context.ts';

export const robotsTxt: Check = {
  id: 'robots_txt',
  title: 'robots.txt (what Google may visit)',
  run({ crawl, site }) {
    const { robots } = crawl;
    const id = this.id;
    if (robots.state === 'unreachable') {
      const serverSide = /^HTTP (?:5|429)/.test(robots.detail);
      if (!serverSide) return [notChecked(id, robots.url, `robots.txt could not be read: ${robots.detail}`)];
      return [problem(id, robots.url, 'critical', 'medium',
        'The robots.txt file gives a server error. While that lasts, Google can stop visiting the site.', `${robots.url} answered ${robots.detail}`)];
    }
    const out: Finding[] = [];
    const blocked = new Set(crawl.blockedForGoogle);
    if (blocked.has(site) || blocked.has(crawl.startUrl)) {
      out.push(problem(id, site, 'critical', 'high', 'robots.txt tells Google not to visit the start page.', `${robots.url} blocks Googlebot from ${site}`));
    }
    const listed = crawl.sitemap.urls.filter((u) => blocked.has(u) && u !== site);
    for (const url of listed) {
      out.push(problem(id, url, 'medium', 'high', 'The sitemap asks Google to index this page, but robots.txt blocks Google from reading it.', `Listed in the sitemap and blocked by ${robots.url}`));
    }
    const others = [...blocked].filter((u) => !listed.includes(u) && u !== site && u !== crawl.startUrl);
    if (others.length) {
      out.push(problem(id, site, 'low', 'low', 'robots.txt blocks some linked pages from Google. This is often on purpose, so check the list.', `Blocked: ${list(others, 10)}`));
    }
    if (out.length) return out;
    if (crawl.stopped && !crawl.pages.length) return [notChecked(id, robots.url, crawl.stopped)];
    return [passed(id, robots.url, robots.state === 'missing' ? 'There is no robots.txt. That is allowed: Google may visit everything.' : 'robots.txt does not block Google from any page found.', `${robots.url}: ${robots.detail}`)];
  },
};

export const noindex: Check = {
  id: 'noindex',
  title: 'noindex (pages hidden from Google)',
  run({ read, home, site }) {
    if (!read.length) return [notChecked(this.id, site, 'No page could be read.')];
    const out = read.filter((p) => p.data.noindex.length).map((p) => {
      const evidence = p.data.noindex.join(' ; ');
      if (p === home) return problem(this.id, p.url, 'critical', 'high', 'The start page tells Google not to show it in search results.', evidence);
      if (isUtilityPage(p.url) && !p.inSitemap) {
        return problem(this.id, p.url, 'low', 'medium', 'This page is hidden from Google. For this kind of page that is usually on purpose.', evidence);
      }
      return problem(this.id, p.url, 'high', 'high', 'This page tells Google not to show it in search results. Check whether that is on purpose.', evidence);
    });
    return out.length ? out : [passed(this.id, site, 'No page read asks Google to hide it.', `No noindex tag or header on ${plural(read.length, 'page')}`)];
  },
};

export const canonicals: Check = {
  id: 'canonical',
  title: 'Canonical tags (which version of a page counts)',
  run(ctx) {
    if (!ctx.read.length) return [notChecked(this.id, ctx.site, 'No page could be read.')];
    const id = this.id;
    const out: Finding[] = [];
    const missing: string[] = [];
    const toHome: string[] = [];
    for (const page of ctx.read) {
      const all = [...new Set(page.data.canonicals)];
      if (!all.length) {
        missing.push(page.url);
        continue;
      }
      const evidence = `canonical: ${list(all)}`;
      if (all.length > 1) {
        out.push(problem(id, page.url, 'medium', 'high', 'This page names more than one main version of itself, so Google may ignore them all.', evidence));
        continue;
      }
      const target = all[0]!;
      if (!URL.canParse(target)) {
        out.push(problem(id, page.url, 'medium', 'high', 'The canonical tag is empty or not a valid address.', `canonical: "${target}"`));
        continue;
      }
      if (target === page.url) continue;
      if (!sameSite(target, page.url)) {
        out.push(problem(id, page.url, page === ctx.home ? 'critical' : 'high', 'high', 'This page tells Google that the main version is on another domain, so Google may show that one instead.', evidence));
        continue;
      }
      const targetPage = ctx.pageAt(target);
      if (targetPage && !targetPage.unreadable && targetPage.status !== 200) {
        out.push(problem(id, page.url, 'high', 'high', 'This page points Google to a main version that does not work.', `${evidence}, which answered HTTP ${targetPage.status}`));
      } else if (targetPage?.data?.noindex.length) {
        out.push(problem(id, page.url, 'high', 'high', 'This page points Google to a main version that is hidden from search.', `${evidence}, which has noindex`));
      } else if (sameAddress(target, page.url) || new URL(target).pathname === new URL(page.url).pathname) {
        if (target.startsWith('http:') && page.url.startsWith('https:')) {
          out.push(problem(id, page.url, 'medium', 'high', 'The secure page names the insecure http version as the main one.', evidence));
        }
      } else if (ctx.home && ctx.resolve(target) === ctx.home.url) {
        toHome.push(page.url);
      } else {
        out.push(problem(id, page.url, 'low', 'medium', 'This page asks Google to show a different page instead. Check whether that is on purpose.', evidence));
      }
    }
    for (const url of toHome) {
      out.push(problem(id, url, 'high', 'high', 'This page tells Google that the start page is its main version, so this page may not appear in search.', `canonical: ${ctx.home!.url}`));
    }
    if (missing.length) {
      out.push(problem(id, ctx.site, 'low', 'high', 'Some pages have no canonical tag. Google then picks the main version itself, which usually works.', `${plural(missing.length, 'page')}: ${list(missing)}`));
    }
    return out.length ? out : [passed(id, ctx.site, 'Canonical tags are present and consistent.', `Checked ${plural(ctx.read.length, 'page')}`)];
  },
};

export const sitemap: Check = {
  id: 'sitemap',
  title: 'Sitemap',
  run(ctx) {
    const id = this.id;
    const { sitemap: map, stopped } = ctx.crawl;
    if (!map.found) {
      if (stopped && !map.errors.length) return [notChecked(id, ctx.site, stopped)];
      const absent = map.errors.every((e) => /HTTP 4(?:04|10)$|not a sitemap file$/.test(e));
      if (!absent) return [notChecked(id, ctx.site, `The sitemap could not be read: ${list(map.errors)}`)];
      return [problem(id, ctx.site, 'low', 'medium', 'No sitemap was found. Google can still find pages through links, but a sitemap helps.', list(map.errors))];
    }
    const out: Finding[] = [];
    if (map.errors.length) out.push(problem(id, ctx.site, 'low', 'high', 'Part of the sitemap could not be read.', list(map.errors)));
    if (!map.urls.length) out.push(problem(id, map.files[0]!, 'medium', 'high', 'The sitemap lists no pages.', `Read: ${list(map.files)}`));

    const offsite = map.urls.filter((u) => !sameSite(u, ctx.site));
    if (offsite.length) out.push(problem(id, map.files[0]!, 'medium', 'high', 'The sitemap lists pages on another domain.', list(offsite)));
    const redirected = map.urls.filter((u) => ctx.resolve(u) !== u);
    if (redirected.length) out.push(problem(id, map.files[0]!, 'low', 'high', 'The sitemap lists old addresses that redirect elsewhere.', list(redirected)));
    for (const url of map.urls) {
      const page = ctx.pageAt(url);
      if (!page || page.unreadable) continue;
      if (page.status !== 200) out.push(problem(id, url, 'medium', 'high', 'The sitemap lists a page that does not work.', `HTTP ${page.status}`));
      else if (page.data?.noindex.length) out.push(problem(id, url, 'medium', 'high', 'The sitemap asks Google to index this page while the page itself says not to.', page.data.noindex.join(' ; ')));
    }
    const listed = new Set(map.urls.map(ctx.resolve));
    const absent = ctx.read.filter((p) => !listed.has(p.url) && !p.data.noindex.length && !isUtilityPage(p.url) && !new URL(p.url).search);
    if (absent.length && map.urls.length && !map.errors.length) {
      out.push(problem(id, ctx.site, 'low', 'high', 'Some pages are missing from the sitemap.', list(absent.map((p) => p.url))));
    }
    return out.length ? out : [passed(id, map.files[0]!, 'The sitemap can be read and matches the pages found.', `Pages listed: ${map.urls.length}`)];
  },
};
