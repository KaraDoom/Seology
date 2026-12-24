import type { ClientInput, Confidence, CrawlResult, Finding, Page, Severity } from '../types.ts';
import type { PageData } from '../crawl/page.ts';
import { sameSite } from '../crawl/url.ts';

export type ReadPage = Page & { data: PageData };

export interface Context {
  input: ClientInput;
  crawl: CrawlResult;
  /** The site address findings about the whole site are filed under. */
  site: string;
  home: ReadPage | null;
  /** Every HTML page that was read, including ones that need JavaScript. */
  read: ReadPage[];
  /** Pages whose content is in the HTML, so their content can be judged. */
  content: ReadPage[];
  /** False when some known pages were not visited, so "no page links here" cannot be concluded. */
  complete: boolean;
  /** Follows recorded redirects to the final address. */
  resolve(url: string): string;
  pageAt(url: string): Page | undefined;
  /** For each address as written in links: the pages that link to it. */
  linkedFrom: Map<string, Set<string>>;
}

export interface Check {
  id: string;
  title: string;
  run(ctx: Context): Finding[];
}

export function buildContext(input: ClientInput, crawl: CrawlResult): Context {
  const redirects = new Map(crawl.redirects.map((r) => [r.from, r.to]));
  const pages = new Map(crawl.pages.map((p) => [p.url, p]));
  const resolve = (url: string) => redirects.get(url) ?? url;
  const read = crawl.pages.filter((p): p is ReadPage => p.data !== null);
  const linkedFrom = new Map<string, Set<string>>();
  for (const page of read) {
    for (const link of page.data.links) {
      if (!sameSite(link.url, crawl.startUrl)) continue;
      let from = linkedFrom.get(link.url);
      if (!from) linkedFrom.set(link.url, (from = new Set()));
      from.add(page.url);
    }
  }
  const content = read.filter((p) => !p.data.needsJavaScript);
  return {
    input, crawl, read, content, resolve, linkedFrom,
    site: crawl.homeUrl ?? crawl.startUrl,
    home: read.find((p) => p.url === crawl.homeUrl) ?? null,
    complete: !crawl.stopped && !crawl.notVisited.length && content.length === read.length && !crawl.pages.some((p) => p.unreadable),
    pageAt: (url) => pages.get(resolve(url)),
  };
}

export function problem(
  check: string, url: string, severity: Severity, confidence: Confidence, message: string, evidence: string,
): Finding {
  return { check, status: 'problem', url, message, evidence: tidy(evidence), severity, confidence };
}

export function passed(check: string, url: string, message: string, evidence: string, confidence: Confidence = 'high'): Finding {
  return { check, status: 'passed', url, message, evidence: tidy(evidence), severity: null, confidence };
}

export function notChecked(check: string, url: string, reason: string): Finding {
  return { check, status: 'not_checked', url, message: 'Not checked.', evidence: tidy(reason), severity: null, confidence: null };
}

/** Page text is untrusted: drop control characters, which could change what the terminal shows, and keep it short. */
export function tidy(text: string, max = 400): string {
  const clean = text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function list(items: Iterable<string>, max = 5): string {
  const all = [...items];
  const more = all.length > max ? ` and ${all.length - max} more` : '';
  return all.slice(0, max).join(', ') + more;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
