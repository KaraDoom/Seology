import { createRequire } from 'node:module';
import type { RobotsInfo } from '../types.ts';
import type { Fetcher } from './fetcher.ts';

interface Rules {
  isAllowed(url: string, ua?: string): boolean | undefined;
  getCrawlDelay(ua?: string): number | undefined;
  getSitemaps(): string[];
}
// The package is CommonJS and its types describe a different export shape.
const parse = createRequire(import.meta.url)('robots-parser') as (url: string, text: string) => Rules;

/** Google ignores anything after this many bytes. */
const MAX_BYTES = 500 * 1024;

export interface Robots {
  info: RobotsInfo;
  allows(url: string, bot: string): boolean;
  crawlDelayMs(bot: string): number;
  sitemaps: string[];
}

/** Reads robots.txt the way Google documents it: 4xx means no rules, 5xx or 429 means stay away. */
export async function loadRobots(origin: string, fetcher: Fetcher): Promise<Robots> {
  const url = new URL('/robots.txt', origin).href;
  const res = await fetcher.get(url);
  const none = { crawlDelayMs: () => 0, sitemaps: [] };

  if (res.error || res.redirectProblem || res.status === null || res.status === 429 || res.status >= 500) {
    const detail = res.error ?? (res.redirectProblem ? `redirect problem (${res.redirectProblem})` : `HTTP ${res.status}`);
    return { ...none, info: { url, state: 'unreachable', detail }, allows: () => false };
  }
  if (res.status >= 400) {
    return { ...none, info: { url, state: 'missing', detail: `HTTP ${res.status}` }, allows: () => true };
  }

  const text = res.body.subarray(0, MAX_BYTES).toString('utf8').replace(/^\uFEFF/, '');
  // Parsed against the page's origin, because the rules apply there even after a redirect.
  const rules = parse(url, text);
  const isHtml = /^\s*<(?:!doctype|html)/i.test(text);
  return {
    info: { url, state: isHtml ? 'missing' : 'found', detail: isHtml ? 'the address returns a web page, not rules' : `HTTP ${res.status}` },
    allows: (u, bot) => rules.isAllowed(u, bot) ?? true,
    crawlDelayMs: (bot) => (rules.getCrawlDelay(bot) ?? 0) * 1000,
    sitemaps: rules.getSitemaps(),
  };
}
