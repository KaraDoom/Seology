import type { PageData } from './crawl/page.ts';

export type Status = 'problem' | 'passed' | 'not_checked';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Confidence = 'high' | 'medium' | 'low';

export interface Finding {
  check: string;
  status: Status;
  url: string;
  /** One plain sentence for a person who does not know SEO. */
  message: string;
  /** What was seen. For not_checked, the reason it could not be checked. */
  evidence: string;
  /** Only problems have a severity. */
  severity: Severity | null;
  /** null for not_checked, because nothing was concluded. */
  confidence: Confidence | null;
}

export interface ObservedRanking {
  search: string;
  /** null means "looked, and did not see the site". */
  position: number | null;
  /** YYYY-MM-DD */
  date: string;
}

export interface ClientInput {
  siteUrl: string;
  businessType: string;
  city: string;
  targetSearches: string[];
  competitors: string[];
  observedRankings: ObservedRanking[];
  permissionConfirmed: boolean;
  /** Names and other words that must never be sent to an AI model. */
  privateWords?: string[];
  /** The site's GitHub repository, for fixes. */
  repoUrl?: string;
  /** Scans by itself this often. */
  scanEvery?: 'week' | 'month';
}

export interface Hop {
  url: string;
  status: number;
  to: string;
}

export interface Page {
  /** The address after any redirects. */
  url: string;
  /** null when no answer arrived. */
  status: number | null;
  /** Set when the page could not be read: network error, bot protection, robots.txt. */
  unreadable: string | null;
  /** Set only for an HTML page that answered 200 and could be read. */
  data: PageData | null;
  inSitemap: boolean;
}

export interface Redirect {
  from: string;
  hops: Hop[];
  /** The final address, or null when the chain never reached a page on this site. */
  to: string | null;
  /** Why it did not reach one. */
  problem: 'loop' | 'too_many' | 'offsite' | null;
}

export type RobotsState = 'found' | 'missing' | 'unreachable';

export interface RobotsInfo {
  url: string;
  state: RobotsState;
  detail: string;
}

export interface SitemapInfo {
  found: boolean;
  /** Addresses of the sitemap files that were read. */
  files: string[];
  errors: string[];
  urls: string[];
}

export interface CrawlResult {
  startUrl: string;
  /** The start page after redirects, when it could be reached. */
  homeUrl: string | null;
  pages: Page[];
  redirects: Redirect[];
  robots: RobotsInfo;
  sitemap: SitemapInfo;
  /** Known addresses robots.txt tells Google not to visit. */
  blockedForGoogle: string[];
  /** Known addresses robots.txt tells this tool not to visit. */
  blockedForUs: string[];
  /** Known addresses left out because the page limit was reached or the crawl stopped. */
  notVisited: string[];
  /** Set when the crawl ended early. */
  stopped: string | null;
  /** Linked files such as PDFs, with the status they answered. */
  files: { url: string; status: number | null }[];
  filesNotVisited: number;
}
