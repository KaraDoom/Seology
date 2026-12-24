import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { APP_NAME, APP_VERSION } from './config.ts';
import { TITLES } from './checks/index.ts';
import { plural, tidy, type Context } from './checks/context.ts';
import type { Finding, Severity } from './types.ts';

const ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];
const EXPLAIN: Record<Severity, string> = {
  critical: 'CRITICAL - can keep the site out of Google',
  high: 'HIGH - likely to hold pages back',
  medium: 'MEDIUM - worth fixing',
  low: 'LOW - minor',
};

export interface ScanFile {
  tool: string;
  version: string;
  startedAt: string;
  finishedAt: string;
  input: Context['input'];
  coverage: object;
  pages: object[];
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

const title = (id: string) => TITLES[id] ?? id;

export function summary(scan: ScanFile, ctx: Context): string {
  const lines: string[] = [];
  const { input } = ctx;
  const problems = scan.findings.filter((f) => f.status === 'problem');
  const unchecked = scan.findings.filter((f) => f.status === 'not_checked');
  const ok = scan.findings.filter((f) => f.status === 'passed');

  lines.push(`${APP_NAME} scan of ${ctx.site}`);
  lines.push(`${input.businessType} in ${input.city}. ${plural(ctx.crawl.pages.length, 'page')} visited, ${ctx.read.length} read.`);
  if (ctx.crawl.stopped) lines.push(`THE SCAN ENDED EARLY: ${ctx.crawl.stopped}`);
  const totals = ORDER.map((s) => `${problems.filter((f) => f.severity === s).length} ${s}`).join(', ');
  lines.push(`Problems: ${totals}. Not checked: ${unchecked.length}. Passed: ${ok.length}.`);
  lines.push('These are possible reasons for poor rankings, not proof of the cause.');

  if (input.observedRankings.length) {
    lines.push('', 'RANKINGS YOU ENTERED BY HAND');
    for (const r of input.observedRankings) lines.push(`  "${r.search}": ${r.position === null ? 'not seen' : `position ${r.position}`} on ${r.date}`);
  }
  for (const severity of ORDER) {
    const group = problems.filter((f) => f.severity === severity);
    if (!group.length) continue;
    lines.push('', EXPLAIN[severity]);
    // The same problem on many pages is explained once.
    const byMessage = Map.groupBy(group, (f) => `${f.check}|${f.message}`);
    for (const same of byMessage.values()) {
      lines.push(`  [${title(same[0]!.check)}] ${same[0]!.message}`);
      for (const f of same.slice(0, 5)) lines.push(`    ${f.url}`, `      ${f.evidence} (confidence: ${f.confidence})`);
      if (same.length > 5) lines.push(`    and ${same.length - 5} more in findings.json`);
    }
  }
  lines.push('', 'NOT CHECKED');
  for (const f of unchecked) lines.push(`  [${title(f.check)}] ${f.evidence}`);
  lines.push('', 'PASSED');
  if (!ok.length) lines.push('  Nothing.');
  for (const f of ok) lines.push(`  [${title(f.check)}] ${f.message} ${f.evidence}`);
  return `${lines.map((l) => /^\s*/.exec(l)![0] + tidy(l, 700)).join('\n')}\n`;
}

/** Each scan gets its own folder, so earlier results stay available for a before-and-after comparison. */
export async function save(clientDir: string, scan: ScanFile, text: string): Promise<string> {
  const dir = path.join(clientDir, 'scans', scan.startedAt.slice(0, 19).replaceAll(':', '-'));
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'findings.json'), `${JSON.stringify(scan, null, 2)}\n`);
  await writeFile(path.join(dir, 'summary.txt'), text);
  return dir;
}
