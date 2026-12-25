import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The product name. Change it here and it changes everywhere the tool shows it. */
export const APP_NAME = 'Seology';
export const APP_VERSION = '0.1.0';

/** How the crawler introduces itself, and the name it looks for in robots.txt. */
export const BOT_NAME = `${APP_NAME}Bot`;
export const USER_AGENT = `${BOT_NAME}/${APP_VERSION} (SEO audit tool)`;

export const projectDir = () => fileURLToPath(new URL('..', import.meta.url));

export interface CrawlLimits {
  maxPages: number;
  /** Shortest wait between two requests to the same site. */
  delayMs: number;
  timeoutMs: number;
  maxBytes: number;
  /** When to stop reading (as from Date.now()), for hosting that ends work after a set time. */
  stopAt?: number;
}

/** A request already under way at the stop time may take this much longer. */
export const STOP_GRACE_MS = 15_000;
export const OUT_OF_TIME = 'the time for one scan on this hosting ran out';

export const CLIENT_LIMITS: CrawlLimits = {
  maxPages: 100,
  delayMs: 1000,
  timeoutMs: 20_000,
  maxBytes: 5_000_000,
};

export const COMPETITOR_LIMITS: CrawlLimits = { ...CLIENT_LIMITS, maxPages: 15 };

export const LIMITS = {
  competitors: 3,
  speedPages: 5,
  redirectHops: 5,
  /** A site may ask for a longer wait in robots.txt. Longer than this and we stop instead. */
  maxCrawlDelayMs: 30_000,
  sitemapFiles: 10,
  sitemapUrls: 5000,
  /** Files such as PDFs that are linked from pages: checked for existence only. */
  linkedFiles: 30,
  /** Stops endless calendars and filters from using up the page limit. */
  queryVariantsPerPath: 5,
};

export const THRESHOLDS = {
  thinWords: 150,
  titleMaxChars: 65,
  deepClicks: 3,
  nearDuplicate: 0.9,
};

/** Where client data is saved. Refuses any folder inside this project, so it cannot reach git. */
export function dataDir(): string {
  const dir = path.resolve(process.env.DATA_DIR || path.join(homedir(), `${APP_NAME}Data`));
  const fromProject = path.relative(projectDir(), dir);
  const inside = fromProject === '' || (!fromProject.startsWith('..') && !path.isAbsolute(fromProject));
  if (inside) {
    throw new Error(`Client data must be saved outside the project folder, but DATA_DIR points to ${dir}`);
  }
  return dir;
}
