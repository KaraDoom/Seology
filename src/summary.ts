import { isStamp, loadScan } from './client.ts';
import type { ScanFile, ScannedPage } from './output.ts';
import { groupProblems } from './report/problems.ts';
import { route, type Step } from './report/html.ts';
import { getJson, putJson, type Store } from './store.ts';
import type { Severity } from './types.ts';

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];
export type Counts = Record<Severity, number>;

/** The main numbers of one scan, kept apart so that a trend does not need every full scan. */
export interface Summary {
  scan: string;
  date: string;
  counts: Counts;
  steps: Step['state'][];
  pagesRead: number;
  pagesShown: number;
  /** Google's mobile score of the start page. null when it was not checked. */
  speed: number | null;
  /** True when known pages were left out, so the counts can be too low. */
  partial: boolean;
}

const KEPT = 12;

/** Areas in the order Google meets them. Every check belongs to one. */
export const AREAS = {
  access: 'Reaching Google',
  links: 'Links',
  content: 'Page content',
  business: 'Business details',
  speed: 'Mobile speed',
  competitors: 'Competitors',
  traffic: 'Google data',
} as const;
export type Area = keyof typeof AREAS;

const AREA_OF: Record<string, Area> = {
  broken_links: 'links', internal_links: 'links', outbound_links: 'links', backlinks: 'links', data_lost_links: 'links',
  target_searches: 'content', titles: 'content', descriptions: 'content', headings: 'content', thin_pages: 'content', duplicate_pages: 'content', image_alt: 'content', javascript: 'content',
  structured_data: 'business', contact_details: 'business', google_business_profile: 'business', reviews: 'business',
  mobile_speed: 'speed',
};
export const areaOf = (check: string): Area => AREA_OF[check] ?? (check.startsWith('competitor_') ? 'competitors' : check.startsWith('data_') ? 'traffic' : 'access');

export const countBySeverity = (items: { severity: Severity | null }[]): Counts =>
  Object.fromEntries(SEVERITIES.map((s) => [s, items.filter((i) => i.severity === s).length])) as Counts;
export const total = (c: Counts) => SEVERITIES.reduce((sum, s) => sum + c[s], 0);

/** Why Google may not show this page, as far as the page itself tells. null when nothing stands in the way. */
export function hiddenReason(page: ScannedPage, blocked: ReadonlySet<string>): string | null {
  if (page.status !== 200) return page.status === null ? 'No answer' : `Answers HTTP ${page.status}`;
  if (page.unreadable || page.words === null) return page.unreadable ?? 'Not a web page';
  if (blocked.has(page.url)) return 'Blocked by robots.txt';
  if (page.noindex) return 'Asks to be hidden (noindex)';
  if (page.canonicals.length && !page.canonicals.includes(page.url)) return 'Names another page as the main version';
  return null;
}

/** A low finding about robots.txt only lists addresses, and is filed under the site itself. */
export const blockedPages = (scan: ScanFile) => new Set(scan.findings.filter((f) => f.check === 'robots_txt' && f.status === 'problem' && f.severity !== 'low').map((f) => f.url));

/** Speed results of a scan, read back from the evidence this tool wrote. */
export function speedScores(scan: ScanFile): { url: string; score: number; details: string }[] {
  return scan.findings.flatMap((f) => {
    const match = f.check === 'mobile_speed' ? /^Mobile score (\d+) of 100[^;]*;?\s*(.*)$/.exec(f.evidence) : null;
    return match ? [{ url: f.url, score: Number(match[1]), details: match[2]! }] : [];
  });
}

export function summarize(name: string, scan: ScanFile): Summary {
  const problems = groupProblems(scan.findings);
  const blocked = blockedPages(scan);
  const speeds = speedScores(scan);
  return {
    scan: name, date: scan.startedAt, counts: countBySeverity(problems.flatMap((p) => p.items)),
    steps: route({ problems, passed: scan.findings.filter((f) => f.status === 'passed') }).map((s) => s.state),
    pagesRead: scan.coverage.pagesRead, pagesShown: scan.pages.filter((p) => hiddenReason(p, blocked) === null).length,
    speed: speeds.find((s) => s.url === scan.coverage.site)?.score ?? null,
    partial: scan.coverage.stoppedEarly !== null || scan.coverage.knownPagesNotVisited.length > 0,
  };
}

/** The latest scans, oldest first. What is missing is worked out once from the full scans and then kept. */
export async function history(store: Store, id: string, scans: string[]): Promise<Summary[]> {
  const wanted = scans.filter(isStamp).slice(0, KEPT);
  if (!wanted.length) return [];
  const key = `clients/${id}/history.json`;
  const kept = new Map(((await getJson<Summary[]>(store, key)) ?? []).map((s) => [s.scan, s]));
  const missing = wanted.filter((s) => !kept.has(s));
  for (const name of missing) {
    const scan = await loadScan(store, id, name);
    if (scan) kept.set(name, summarize(name, scan));
  }
  const all = wanted.flatMap((s) => kept.get(s) ?? []).reverse();
  if (missing.length) await putJson(store, key, all);
  return all;
}
