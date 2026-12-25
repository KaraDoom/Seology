import { notChecked, problem } from '../checks/context.ts';
import type { Finding, Severity } from '../types.ts';
import type { ClientData, VisitRow } from './import.ts';

export const DATA_LIMITS = {
  rows: 20,
  /** Below these counts a percentage says little. */
  minImpressions: 100,
  minPositionImpressions: 10,
  minPreviousClicks: 10,
  minSessions: 50,
  lowClickRate: 0.02,
  highBounce: 0.7,
  lossShare: 0.2,
  /** Search Console exports stop at this many rows. */
  searchConsoleRows: 1000,
};

export interface Section {
  id: string;
  title: string;
  /** Why the section was left out. null when it was made. */
  skipped: string | null;
  /** How to read the table, and what it cannot show. */
  note: string;
  columns: string[];
  rows: string[][];
  findings: Finding[];
}

const pct = (n: number) => `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`;
const num = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 });
const count = (n: number | null) => (n === null ? 'not in file' : num(n));

interface Item {
  url: string;
  cells: string[];
  evidence: string;
}

function section(
  id: string, title: string, note: string, columns: string[], message: string, severity: Severity, items: Item[],
): Section {
  return {
    id, title, skipped: null, note, columns,
    rows: items.slice(0, DATA_LIMITS.rows).map((i) => i.cells),
    findings: items.slice(0, DATA_LIMITS.rows).map((i) => problem(id, i.url, severity, 'medium', message, i.evidence)),
  };
}

const skip = (id: string, title: string, reason: string, site: string): Section => ({
  id, title, skipped: reason, note: '', columns: [], rows: [], findings: [notChecked(id, site, reason)],
});

const NEED = {
  queries: 'No Search Console export with searches (Queries.csv) was found.',
  pages: 'No Search Console export with pages (Pages.csv) was found.',
  visits: 'No Analytics export with a page column was found.',
  ads: 'No Google Ads search terms export was found.',
};

export function buildSections(data: ClientData, site: string): Section[] {
  const L = DATA_LIMITS;
  const out: Section[] = [];
  const { queries, pages, visits, ads } = data;

  {
    const [id, title] = ['data_few_clicks', 'Seen often, clicked rarely'];
    if (!queries) out.push(skip(id, title, NEED.queries, site));
    else {
      const items = queries.filter((q) => q.impressions >= L.minImpressions && q.position > 0 && q.position <= 10 && q.clicks / q.impressions < L.lowClickRate)
        .sort((a, b) => b.impressions - a.impressions)
        .map((q) => ({
          url: site,
          cells: [q.key, num(q.impressions), num(q.clicks), pct(q.clicks / q.impressions), num(q.position)],
          evidence: `"${q.key}": seen ${num(q.impressions)} times, ${num(q.clicks)} clicks (${pct(q.clicks / q.impressions)}), average position ${num(q.position)}`,
        }));
      out.push(section(id, title, `Searches in the top 10 with at least ${L.minImpressions} views and under ${pct(L.lowClickRate)} clicks. Ads, maps and Google's own answers also take clicks, so a better title is worth trying but may not be enough.`,
        ['Search', 'Views', 'Clicks', 'Click rate', 'Position'], 'People see the site for this search but rarely click it.', 'medium', items));
    }
  }
  {
    const [id, title] = ['data_near_top', 'Close to the first page (positions 8 to 20)'];
    if (!queries) out.push(skip(id, title, NEED.queries, site));
    else {
      const items = queries.filter((q) => q.position >= 8 && q.position <= 20 && q.impressions >= L.minPositionImpressions)
        .sort((a, b) => b.impressions - a.impressions)
        .map((q) => ({
          url: site,
          cells: [q.key, num(q.position), num(q.impressions), num(q.clicks)],
          evidence: `"${q.key}": average position ${num(q.position)}, seen ${num(q.impressions)} times, ${num(q.clicks)} clicks`,
        }));
      out.push(section(id, title, 'Google already connects the site with these searches, so they are often the best place to start. Position is an average and changes by place and person.',
        ['Search', 'Position', 'Views', 'Clicks'], 'The site appears just outside the most visible places for this search.', 'medium', items));
    }
  }
  {
    const [id, title] = ['data_losing_traffic', 'Pages losing visits from Google'];
    if (!pages) out.push(skip(id, title, NEED.pages, site));
    else if (pages.every((p) => p.previousClicks === null)) {
      out.push(skip(id, title, 'The Search Console page export covers one period only. Export it with "Compare" turned on, or upload an older page export as the earlier period.', site));
    } else {
      const lost = (p: { clicks: number; previousClicks: number | null }) => p.previousClicks! - p.clicks;
      const items = pages.filter((p) => p.previousClicks! >= L.minPreviousClicks && lost(p) / p.previousClicks! >= L.lossShare)
        .sort((a, b) => lost(b) - lost(a))
        .map((p) => ({
          url: URL.canParse(p.key) ? p.key : site,
          cells: [p.key, num(p.previousClicks!), num(p.clicks), `-${pct(lost(p) / p.previousClicks!)}`],
          evidence: `${num(p.previousClicks!)} clicks before, ${num(p.clicks)} now (down ${pct(lost(p) / p.previousClicks!)})`,
        }));
      out.push(section(id, title, `Pages with at least ${L.minPreviousClicks} clicks before and ${pct(L.lossShare)} or more lost. The time of year can explain a drop, so compare with the same months last year when you can.`,
        ['Page', 'Clicks before', 'Clicks now', 'Change'], 'This page gets fewer visits from Google than before.', 'high', items));
    }
  }

  const leads = (v: VisitRow) => (v.calls === null && v.forms === null ? v.leads : (v.calls ?? 0) + (v.forms ?? 0));
  const leadCells = (v: VisitRow) => [count(v.calls), count(v.forms), count(v.leads)];
  const leadText = (v: VisitRow) => (v.calls === null && v.forms === null
    ? `key events: ${count(v.leads)} (calls and forms not separated in the file)`
    : `calls: ${count(v.calls)}, forms: ${count(v.forms)}`);
  {
    const [id, title] = ['data_high_bounce', 'Visits that end quickly, beside calls and forms'];
    if (!visits) out.push(skip(id, title, NEED.visits, site));
    else if (visits.every((v) => v.bounceRate === null || v.sessions === null)) {
      out.push(skip(id, title, 'The Analytics export has no bounce rate or engagement rate with sessions. Add those columns and export again.', site));
    } else {
      const items = visits.filter((v) => (v.sessions ?? 0) >= L.minSessions && (v.bounceRate ?? 0) >= L.highBounce)
        .sort((a, b) => b.sessions! - a.sessions!)
        .map((v) => ({
          url: v.url,
          cells: [v.url, num(v.sessions!), pct(v.bounceRate!), ...leadCells(v)],
          evidence: `${num(v.sessions!)} visits, bounce rate ${pct(v.bounceRate!)}, ${leadText(v)}`,
        }));
      out.push(section(id, title, 'A high bounce rate is not evidence of why a page ranks poorly. Someone can read a page, phone the business and still count as a bounce, so look at the calls and forms beside it.',
        ['Page', 'Visits', 'Bounce rate', 'Calls', 'Forms', 'All key events'], 'Many visits to this page end quickly. This says nothing about ranking; check whether visitors find what they need.', 'low', items));
    }
  }
  {
    const [id, title] = ['data_no_leads', 'Visits without calls or forms'];
    if (!visits) out.push(skip(id, title, NEED.visits, site));
    else if (visits.every((v) => v.sessions === null)) out.push(skip(id, title, 'The Analytics export has no Sessions column.', site));
    else if (visits.every((v) => leads(v) === null)) {
      out.push(skip(id, title, 'The Analytics export has no key events, calls or forms column.', site));
    } else if (!visits.some((v) => (leads(v) ?? 0) > 0)) {
      out.push(skip(id, title, 'No page has a single call, form or key event. Most likely they are not being tracked, so no page can be singled out.', site));
    } else {
      const items = visits.filter((v) => (v.sessions ?? 0) >= L.minSessions && leads(v) === 0)
        .sort((a, b) => b.sessions! - a.sessions!)
        .map((v) => ({ url: v.url, cells: [v.url, num(v.sessions!), ...leadCells(v)], evidence: `${num(v.sessions!)} visits, ${leadText(v)}` }));
      out.push(section(id, title, `Pages with at least ${L.minSessions} visits and no recorded lead. Calls made by typing the number into a phone are not recorded.`,
        ['Page', 'Visits', 'Calls', 'Forms', 'All key events'], 'People visit this page, but no call or form was recorded from it.', 'medium', items));
    }
  }
  {
    const [id, title] = ['data_paid_not_ranking', 'Paid for in Ads, not ranking in normal results'];
    if (!ads || !queries) out.push(skip(id, title, [!ads && NEED.ads, !queries && NEED.queries].filter(Boolean).join(' '), site));
    else {
      const rank = new Map(queries.map((q) => [q.key.toLowerCase(), q.position]));
      const full = queries.length >= L.searchConsoleRows;
      const items = ads.filter((a) => a.clicks > 0 && (rank.get(a.search) ?? 99) > 10)
        .sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0) || b.clicks - a.clicks)
        .map((a) => {
          const position = rank.has(a.search) ? num(rank.get(a.search)!) : 'not in export';
          return {
            url: site,
            cells: [a.search, num(a.clicks), count(a.cost), count(a.conversions), position],
            evidence: `"${a.search}": ${num(a.clicks)} paid clicks, cost ${count(a.cost)}, conversions ${count(a.conversions)}, normal position ${position}`,
          };
        });
      out.push(section(id, title, `Searches the business pays for while the site is not in the top 10 normal results. Search Console leaves out rare searches${full ? ' and this export reached its row limit' : ''}, so "not in export" does not prove the site is absent. Cost is in the currency of the Ads account.`,
        ['Search', 'Paid clicks', 'Cost', 'Conversions', 'Normal position'], 'The business pays for this search but was not found in the top 10 normal results.', 'medium', items));
    }
  }
  return out;
}
