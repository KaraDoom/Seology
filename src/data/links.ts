import { notChecked, problem } from '../checks/context.ts';
import { sameAddress } from '../crawl/url.ts';
import type { ScanFile } from '../output.ts';
import { toNumber, type Table } from './csv.ts';
import type { Section } from './sections.ts';

/** Links from other websites, from the Links report in Search Console. */
export interface LinkData {
  /** Websites that link here. */
  sites: { site: string; links: number; pages: number | null }[] | null;
  /** Pages of the client's site that others link to. */
  targets: { url: string; links: number; sites: number | null }[] | null;
  /** Single links, with the day Google last saw each one. */
  list: { from: string; seen: string | null }[] | null;
  /** The words others use in their links, most used first. */
  texts: string[] | null;
}

export type LinkKind = keyof LinkData;
export const LINK_USE: Record<LinkKind, string> = { sites: 'Websites that link here', targets: 'Pages others link to', list: 'Single links', texts: 'Words used in links' };

const has = (columns: string[], test: RegExp) => columns.some((c) => test.test(c));

/** The first column decides, because these files name it after what each row is about. */
export function linkKindOf(columns: string[]): LinkKind | null {
  const [first = ''] = columns;
  if (/^(?:top )?(?:linking )?sites?$/.test(first) && has(columns, /linking pages/)) return 'sites';
  if (/^(?:top )?(?:target|linked)? ?pages?$/.test(first) && has(columns, /incoming links|linking sites/)) return 'targets';
  if (/^linking page$/.test(first)) return 'list';
  return has(columns, /^(?:top linking |link )text$/) ? 'texts' : null;
}

export function readLinks(kind: LinkKind, table: Table): LinkData[LinkKind] {
  const at = (test: RegExp) => table.columns.findIndex((c) => test.test(c));
  const count = (row: string[], i: number) => (i < 0 ? null : toNumber(row[i]));
  const rows = table.rows.filter((r) => r[0]);
  if (kind === 'sites') return rows.map((r) => ({ site: r[0]!.toLowerCase(), links: count(r, at(/linking pages/)) ?? 0, pages: count(r, at(/target pages/)) }));
  if (kind === 'targets') return rows.map((r) => ({ url: r[0]!, links: count(r, at(/incoming links/)) ?? 0, sites: count(r, at(/linking sites/)) }));
  if (kind === 'texts') return rows.map((r) => r[Math.max(at(/text$/), 0)]!).filter(Boolean);
  return rows.map((r) => {
    const day = r[at(/last crawled|discovered/)] ?? '';
    return { from: r[0]!, seen: Number.isNaN(Date.parse(day)) ? null : day.slice(0, 10) };
  });
}

const ID = 'data_lost_links';
const TITLE = 'Links from other sites that lead nowhere';

/** Compares the pages others link to with what the scan found there. */
export function linkSection(links: LinkData, scan: Pick<ScanFile, 'pages' | 'coverage'>): Section {
  const { site } = scan.coverage;
  const skipped = (reason: string): Section => ({ id: ID, title: TITLE, skipped: reason, note: '', columns: [], rows: [], findings: [notChecked(ID, site, reason)] });
  if (!links.targets) return skipped('No “Top linked pages” export from the Links report in Search Console was found.');
  const seen = links.targets.flatMap((t) => {
    const page = scan.pages.find((p) => URL.canParse(t.url) && sameAddress(p.url, t.url));
    return page ? [{ ...t, status: page.status }] : [];
  });
  if (!seen.length) return skipped('None of the pages others link to were part of the scan.');
  const lost = seen.filter((t) => t.status !== null && t.status >= 400);
  return {
    id: ID, title: TITLE, skipped: null, columns: ['Page', 'Links', 'Sites', 'Answer'],
    note: `${seen.length} of the ${links.targets.length} linked pages were part of the scan. The others are not checked.`,
    rows: lost.map((t) => [t.url, String(t.links), t.sites === null ? 'not in file' : String(t.sites), `HTTP ${t.status}`]),
    findings: lost.map((t) => problem(ID, t.url, 'high', 'high', 'Other websites link to this page, but it does not load.', `${t.links} links from other sites; the page answers HTTP ${t.status}`)),
  };
}
