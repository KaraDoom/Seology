import { normalizeUrl } from '../crawl/url.ts';
import type { Store } from '../store.ts';
import { LINK_USE, linkKindOf, readLinks, type LinkData } from './links.ts';
import { decode, readTable, toNumber, type Table } from './csv.ts';

export interface SearchRow {
  /** The search, or the page address. */
  key: string;
  clicks: number;
  impressions: number;
  position: number;
  previousClicks: number | null;
}

export interface VisitRow {
  url: string;
  sessions: number | null;
  /** 0 to 1 */
  bounceRate: number | null;
  calls: number | null;
  forms: number | null;
  /** All key events together, when the export does not separate calls and forms. */
  leads: number | null;
}

export interface AdRow {
  search: string;
  clicks: number;
  cost: number | null;
  conversions: number | null;
}

export interface ClientData {
  queries: SearchRow[] | null;
  pages: SearchRow[] | null;
  visits: VisitRow[] | null;
  ads: AdRow[] | null;
  links: LinkData;
  /** What each file was recognised as, or why it was not used. */
  files: { name: string; use: string }[];
}

type Kind = 'queries' | 'pages' | 'visits' | 'ads';

const QUERY = /^(?:top quer(?:y|ies)|quer(?:y|ies))$/;
const PAGE = /^(?:top pages?|pages?|url)$/;
const GA_PAGE = /^(?:landing page(?: \+ query string)?|page path(?: and screen class| \+ query string.*)?|page|page location|url)$/;
const CALLS = /\b(?:calls?|phone)\b|(?:call|phone|tel)_/;
const FORMS = /\b(?:forms?|enquir(?:y|ies)|inquir(?:y|ies))\b|form_|_form|generate_lead/;

const has = (columns: string[], test: RegExp) => columns.some((c) => test.test(c));

function kindOf(columns: string[]): Kind | null {
  if (has(columns, /^search term$/) && has(columns, /^(?:cost|clicks)$/)) return 'ads';
  const searchConsole = has(columns, /clicks$/) && has(columns, /impressions$/) && has(columns, /position$/);
  if (searchConsole && QUERY.test(columns[0]!)) return 'queries';
  if (searchConsole && PAGE.test(columns[0]!)) return 'pages';
  if (has(columns, GA_PAGE) && has(columns, /^sessions$|bounce rate|engagement rate|^(?:key events|conversions)$/)) return 'visits';
  if (has(columns, GA_PAGE) && (has(columns, CALLS) || has(columns, FORMS))) return 'visits';
  return null;
}

function searchRows(table: Table): SearchRow[] {
  // A comparison export has each measure twice: "Last 28 days Clicks", "Previous 28 days Clicks".
  const find = (measure: RegExp) => {
    const all = table.columns.flatMap((c, i) => (measure.test(c) ? [i] : []));
    const old = all.length > 1 ? (all.find((i) => /previous|last year/.test(table.columns[i]!)) ?? all[1]!) : -1;
    return { now: all.find((i) => i !== old)!, old };
  };
  const clicks = find(/clicks$/);
  const impressions = find(/impressions$/);
  const position = find(/position$/);
  return table.rows.flatMap((row) => {
    const key = row[0]!;
    if (!key) return [];
    return [{
      key,
      clicks: toNumber(row[clicks.now]) ?? 0,
      impressions: toNumber(row[impressions.now]) ?? 0,
      position: toNumber(row[position.now]) ?? 0,
      previousClicks: clicks.old >= 0 ? (toNumber(row[clicks.old]) ?? 0) : null,
    }];
  });
}

function visitRows(table: Table, site: string): VisitRow[] {
  const at = (test: RegExp) => table.columns.findIndex((c) => test.test(c));
  const col = { url: at(GA_PAGE), sessions: at(/^sessions$/), bounce: at(/^bounce rate$/), engaged: at(/^engagement rate$/), leads: at(/^(?:key events|conversions)$/) };
  const calls = table.columns.flatMap((c, i) => (i !== col.url && CALLS.test(c) ? [i] : []));
  const forms = table.columns.flatMap((c, i) => (i !== col.url && !calls.includes(i) && FORMS.test(c) ? [i] : []));
  const cell = (row: string[], i: number) => (i < 0 ? null : toNumber(row[i]));
  const total = (row: string[], columns: number[]) => (columns.length ? columns.reduce((sum, i) => sum + (toNumber(row[i]) ?? 0), 0) : null);

  // Analytics writes 0.45, but a file edited in Excel can hold 45. Judge by the whole column.
  const rateColumn = col.bounce >= 0 ? col.bounce : col.engaged;
  const asPercent = rateColumn >= 0 && table.rows.some((r) => !r[rateColumn]?.includes('%') && (toNumber(r[rateColumn]) ?? 0) > 1);
  const rate = (row: string[]) => {
    const raw = cell(row, rateColumn);
    if (raw === null) return null;
    const share = asPercent && !row[rateColumn]!.includes('%') ? raw / 100 : raw;
    return col.bounce >= 0 ? share : 1 - share;
  };

  const byUrl = new Map<string, VisitRow>();
  for (const row of table.rows) {
    const where = row[col.url] ?? '';
    // Totals have an empty page. "(not set)" and "(other)" are not pages.
    if (!where || where.startsWith('(') || /^(?:grand )?total/i.test(where)) continue;
    const url = normalizeUrl(/^https?:/i.test(where) ? where : `/${where.replace(/^\//, '')}`, site);
    if (!url || byUrl.has(url)) continue;
    byUrl.set(url, {
      url, sessions: cell(row, col.sessions), bounceRate: rate(row),
      calls: total(row, calls), forms: total(row, forms), leads: cell(row, col.leads),
    });
  }
  return [...byUrl.values()];
}

function adRows(table: Table): AdRow[] {
  const at = (name: string) => table.columns.indexOf(name);
  const term = at('search term');
  const byTerm = new Map<string, AdRow>();
  for (const row of table.rows) {
    const search = row[term]?.toLowerCase() ?? '';
    if (!search || /^total/i.test(row[0]!) || /^(?:total|--)/i.test(search) || row.length < table.columns.length / 2) continue;
    const seen = byTerm.get(search) ?? { search, clicks: 0, cost: null, conversions: null };
    // The same search appears once per campaign and match type.
    seen.clicks += toNumber(row[at('clicks')]) ?? 0;
    for (const name of ['cost', 'conversions'] as const) {
      const value = at(name) < 0 ? null : toNumber(row[at(name)]);
      if (value !== null) seen[name] = (seen[name] ?? 0) + value;
    }
    byTerm.set(search, seen);
  }
  return [...byTerm.values()];
}

/** Adds measures that an earlier Analytics file did not have, page by page. */
function mergeVisits(into: VisitRow[], more: VisitRow[]): boolean {
  const byUrl = new Map(into.map((r) => [r.url, r]));
  let clash = false;
  for (const row of more) {
    const have = byUrl.get(row.url);
    if (!have) {
      into.push(row);
      continue;
    }
    for (const key of ['sessions', 'bounceRate', 'calls', 'forms', 'leads'] as const) {
      if (have[key] === null) have[key] = row[key];
      else if (row[key] !== null && row[key] !== have[key]) clash = true;
    }
  }
  return clash;
}

const USE: Record<Kind, string> = {
  queries: 'Search Console searches', pages: 'Search Console pages', visits: 'Analytics pages', ads: 'Google Ads search terms',
};

export const noData = (): ClientData => ({ queries: null, pages: null, visits: null, ads: null, links: { sites: null, targets: null, list: null, texts: null }, files: [] });

/** Reads every imported file. Files are recognised by their columns, so names do not matter. */
export async function importData(store: Store, prefix: string, site: string): Promise<ClientData> {
  const data = noData();
  const names = (await store.list(prefix)).map((key) => key.slice(prefix.length));
  let previousPages: SearchRow[] | null = null;

  for (const name of names) {
    const note = (use: string) => data.files.push({ name, use });
    const table = readTable(decode((await store.get(prefix + name)) ?? Buffer.alloc(0)), (columns) => kindOf(columns) !== null || linkKindOf(columns) !== null);
    const linkKind = table && linkKindOf(table.columns);
    if (table && linkKind) {
      if (data.links[linkKind]) note(`not used: another file already holds “${LINK_USE[linkKind]}”`);
      else {
        Object.assign(data.links, { [linkKind]: readLinks(linkKind, table) });
        note(`Search Console links: ${LINK_USE[linkKind].toLowerCase()}`);
      }
      continue;
    }
    const kind = table && kindOf(table.columns);
    if (!table || !kind) {
      note('not used: the columns were not recognised (exports must be in English)');
      continue;
    }
    const isPrevious = /previous/i.test(name);
    if (kind === 'pages' && isPrevious) {
      previousPages = searchRows(table);
      note('Search Console pages, earlier period');
    } else if (isPrevious) {
      note('not used: only the page export is compared with an earlier period');
    } else if (kind === 'visits') {
      const rows = visitRows(table, site);
      const clash = data.visits ? mergeVisits(data.visits, rows) : false;
      data.visits ??= rows;
      note(USE.visits + (clash ? ' (some numbers differ from an earlier file, which was kept; check that the dates match)' : ''));
    } else if (data[kind]) {
      note(`not used: another file already holds ${USE[kind]}`);
    } else {
      if (kind === 'ads') data.ads = adRows(table);
      else data[kind] = searchRows(table);
      note(USE[kind]);
    }
  }

  if (previousPages && data.pages) {
    const now = new Map(data.pages.map((p) => [p.key, p]));
    for (const old of previousPages) {
      const page = now.get(old.key);
      if (page) page.previousClicks ??= old.clicks;
      else data.pages.push({ ...old, clicks: 0, impressions: 0, position: 0, previousClicks: old.clicks });
    }
    for (const page of data.pages) page.previousClicks ??= 0;
  }
  return data;
}
