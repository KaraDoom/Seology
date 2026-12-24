import { APP_NAME, APP_VERSION } from './config.ts';
import type { Context } from './checks/context.ts';
import type { CrawlResult, Finding, Severity } from './types.ts';

const ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];
export interface Coverage {
  site: string;
  pagesVisited: number;
  pagesRead: number;
  pagesNeedingJavaScript: number;
  knownPagesNotVisited: string[];
  stoppedEarly: string | null;
  robots: CrawlResult['robots'];
  sitemapFiles: string[];
  redirects: CrawlResult['redirects'];
}

export interface ScannedPage {
  url: string;
  status: number | null;
  unreadable: string | null;
  inSitemap: boolean;
  title: string | null;
  description: string | null;
  h1: string[];
  words: number | null;
  noindex: boolean | null;
  canonicals: string[];
}

export interface ScanFile {
  tool: string;
  version: string;
  startedAt: string;
  finishedAt: string;
  input: Context['input'];
  coverage: Coverage;
  pages: ScannedPage[];
  findings: Finding[];
}

export function buildScanFile(ctx: Context, findings: Finding[], startedAt: Date, finishedAt: Date): ScanFile {
  const { crawl } = ctx;
  return {
    tool: APP_NAME,
    version: APP_VERSION,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    input: ctx.input,
    coverage: {
      site: ctx.site, pagesVisited: crawl.pages.length, pagesRead: ctx.read.length, pagesNeedingJavaScript: ctx.read.length - ctx.content.length,
      knownPagesNotVisited: crawl.notVisited, stoppedEarly: crawl.stopped, robots: crawl.robots, sitemapFiles: crawl.sitemap.files, redirects: crawl.redirects,
    },
    pages: crawl.pages.map((p) => ({
      url: p.url, status: p.status, unreadable: p.unreadable, inSitemap: p.inSitemap,
      title: p.data?.title ?? null, description: p.data?.description ?? null, h1: p.data?.headings.filter((h) => h.level === 1).map((h) => h.text) ?? [],
      words: p.data?.words ?? null, noindex: p.data ? p.data.noindex.length > 0 : null, canonicals: p.data?.canonicals ?? [],
    })),
    findings: [...findings].sort((a, b) => rank(a) - rank(b)),
  };
}

function rank(f: Finding): number {
  if (f.status === 'problem') return ORDER.indexOf(f.severity!);
  return f.status === 'not_checked' ? 10 : 20;
}
