import { BOT_NAME, LIMITS, OUT_OF_TIME, type CrawlLimits } from '../config.ts';
import type { CrawlResult, Page, Redirect } from '../types.ts';
import { Fetcher, type FetchResult } from './fetcher.ts';
import { readPage } from './page.ts';
import { loadRobots, type Robots } from './robots.ts';
import { loadSitemap } from './sitemap.ts';
import { isAction, isAsset, isDocument, normalizeUrl, sameSite } from './url.ts';

export interface CrawlOptions {
  limits: CrawlLimits;
  /** Lower numbers are visited first. Used to reach a competitor's service pages early. */
  priority?: (url: string, linkText: string) => number;
  onPage?: (count: number, url: string) => void;
}

/** Names the bot protection that answered instead of the page, if any. */
function botWall(res: FetchResult): string | null {
  if (res.headers.get('cf-mitigated') === 'challenge') return 'bot protection (Cloudflare challenge)';
  const start = res.body.subarray(0, 4096).toString('utf8');
  if (/<title>\s*(?:Just a moment|Attention Required|Access Denied|Pardon Our Interruption|Are you a robot)/i.test(start)) {
    return 'a bot protection page';
  }
  if (res.status === 401 || res.status === 403) return `the site refused this tool (HTTP ${res.status})`;
  if (res.status === 429) return 'the site said this tool makes too many requests (HTTP 429)';
  return null;
}

export async function crawl(input: string, options: CrawlOptions): Promise<CrawlResult> {
  const startUrl = normalizeUrl(input);
  if (!startUrl) throw new Error(`Not a web address: ${input}`);
  const { limits } = options;
  const fetcher = new Fetcher(limits);
  const late = () => limits.stopAt !== undefined && Date.now() + fetcher.delayMs >= limits.stopAt;

  const robotsByOrigin = new Map<string, Robots>();
  const robotsFor = async (url: string): Promise<Robots> => {
    const origin = new URL(url).origin;
    let robots = robotsByOrigin.get(origin);
    if (!robots) {
      robots = await loadRobots(origin, fetcher);
      robotsByOrigin.set(origin, robots);
      fetcher.delayMs = Math.max(fetcher.delayMs, robots.crawlDelayMs(BOT_NAME));
    }
    return robots;
  };
  const gate = async (url: string) => (await robotsFor(url)).allows(url, BOT_NAME);

  const result: CrawlResult = {
    startUrl, homeUrl: null, pages: [], redirects: [],
    robots: (await robotsFor(startUrl)).info,
    sitemap: { found: false, files: [], errors: [], urls: [] },
    blockedForGoogle: [], blockedForUs: [], notVisited: [], stopped: null, files: [], filesNotVisited: 0,
  };

  if (result.robots.state === 'unreachable') {
    result.stopped = `robots.txt could not be read (${result.robots.detail}), so it is not known what may be visited`;
    result.notVisited.push(startUrl);
    return result;
  }
  if (fetcher.delayMs > LIMITS.maxCrawlDelayMs) {
    result.stopped = `robots.txt asks for ${fetcher.delayMs / 1000} seconds between requests, which is too slow to scan`;
    result.notVisited.push(startUrl);
    return result;
  }

  const queue: { url: string; order: number }[] = [];
  const known = new Set<string>();
  const documents = new Set<string>();
  const variants = new Map<string, number>();
  let counter = 0;

  const add = async (url: string, text: string, last: boolean) => {
    if (known.has(url) || !sameSite(url, startUrl) || isAction(url)) return;
    known.add(url);
    if (isAsset(url)) {
      if (isDocument(url)) documents.add(url);
      return;
    }
    const robots = await robotsFor(url);
    // When robots.txt is unreachable for another form of the domain, no rule was read to report.
    if (robots.info.state === 'found' && !robots.allows(url, 'Googlebot')) result.blockedForGoogle.push(url);
    if (!robots.allows(url, BOT_NAME)) {
      result.blockedForUs.push(url);
      return;
    }
    const u = new URL(url);
    if (u.search) {
      const count = (variants.get(u.pathname) ?? 0) + 1;
      variants.set(u.pathname, count);
      if (count > LIMITS.queryVariantsPerPath) {
        result.notVisited.push(url);
        return;
      }
    }
    queue.push({ url, order: (options.priority?.(url, text) ?? 0) * 1e6 + (last ? 5e5 : 0) + counter++ });
  };

  const byUrl = new Map<string, Page>();
  const inSitemap = new Set<string>();
  let visited = 0;
  let refusals = 0;

  await add(startUrl, '', false);
  if (!queue.length) {
    result.stopped = 'robots.txt does not allow this tool to visit the start page';
  }

  while (queue.length) {
    if (visited >= limits.maxPages) break;
    if (late()) {
      result.stopped = OUT_OF_TIME;
      break;
    }
    queue.sort((a, b) => a.order - b.order);
    const { url } = queue.shift()!;
    if (byUrl.has(url)) continue;
    visited++;
    options.onPage?.(visited, url);
    const res = await fetcher.get(url, gate);

    if (res.hops.length) {
      const problem = res.redirectProblem === 'robots' ? null : res.redirectProblem;
      const redirect: Redirect = { from: url, hops: res.hops, to: res.redirectProblem ? null : res.url, problem };
      result.redirects.push(redirect);
      if (res.redirectProblem) {
        if (url === startUrl) {
          result.stopped = `the start page redirects to ${res.hops.at(-1)!.to}, which ${
            problem === 'offsite' ? 'is on another domain. Scan that address instead' : problem ? 'never reaches a page' : 'robots.txt does not allow this tool to visit'
          }`;
        }
        continue;
      }
      known.add(res.url);
      if (byUrl.has(res.url)) continue;
    }

    const wall = res.error ? null : botWall(res);
    const page: Page = {
      url: res.url,
      status: res.status,
      unreadable: res.error ?? wall,
      data: null,
      inSitemap: false,
    };
    result.pages.push(page);
    byUrl.set(res.url, page);
    if (visited === 1) result.homeUrl = res.url;

    refusals = wall || res.status === 503 || res.status === null ? refusals + 1 : 0;
    if (visited === 1 && page.unreadable) {
      result.stopped = `the start page could not be read: ${page.unreadable}`;
      break;
    }
    if (refusals >= 5) {
      result.stopped = `five pages in a row could not be read (last reason: ${page.unreadable ?? `HTTP ${res.status}`})`;
      break;
    }

    if (visited === 1) {
      const origin = new URL(res.url).origin;
      const robots = await robotsFor(origin);
      result.robots = robots.info;
      if (fetcher.delayMs > LIMITS.maxCrawlDelayMs) {
        result.stopped = `robots.txt asks for ${fetcher.delayMs / 1000} seconds between requests, which is too slow to scan`;
        break;
      }
      result.sitemap = await loadSitemap(origin, robots.sitemaps, fetcher, gate);
    }

    const type = res.headers.get('content-type') ?? '';
    const isHtml = /html/i.test(type) || (!type && /<html|<!doctype html/i.test(res.body.subarray(0, 1024).toString('latin1')));
    if (!page.unreadable && res.status === 200 && isHtml) {
      page.data = readPage(res.body, res.headers, res.url);
      for (const link of page.data.links) await add(link.url, link.text, false);
    }
    if (visited === 1) {
      for (const url of result.sitemap.urls) await add(url, '', true);
    }
  }

  result.notVisited.push(...queue.map((q) => q.url).filter((u) => !byUrl.has(u)));
  if (result.stopped === null) {
    const files = [...documents];
    result.filesNotVisited = Math.max(0, files.length - LIMITS.linkedFiles);
    for (const [i, url] of files.slice(0, LIMITS.linkedFiles).entries()) {
      if (late()) {
        result.filesNotVisited = files.length - i;
        break;
      }
      if (!(await gate(url))) continue;
      const res = await fetcher.get(url, gate, 'HEAD');
      result.files.push({ url, status: res.redirectProblem ? null : res.status });
    }
  }

  for (const url of result.sitemap.urls) inSitemap.add(url);
  for (const page of result.pages) page.inSitemap = inSitemap.has(page.url);
  return result;
}
