import { CLIENT_LIMITS, COMPETITOR_LIMITS, type CrawlLimits } from './config.ts';
import { buildContext, type Context } from './checks/context.ts';
import { runChecks } from './checks/index.ts';
import { checkCompetitors } from './competitors.ts';
import { crawl } from './crawl/crawler.ts';
import { buildScanFile, type ScanFile } from './output.ts';
import { checkSpeed, pickSpeedPages } from './speed.ts';
import type { ClientInput } from './types.ts';

export interface ScanOptions {
  client?: CrawlLimits;
  competitor?: CrawlLimits;
  log?: (line: string) => void;
}

export async function scan(input: ClientInput, options: ScanOptions = {}): Promise<{ scan: ScanFile; ctx: Context }> {
  if (!input.permissionConfirmed) throw new Error('This client has not been marked as having given permission, so the site was not scanned.');
  const log = options.log ?? (() => {});
  const startedAt = new Date();
  const limits = options.client ?? CLIENT_LIMITS;

  log(`Reading ${input.siteUrl} (up to ${limits.maxPages} pages, one at a time)`);
  const ctx = buildContext(input, await crawl(input.siteUrl, { limits, onPage: (n, url) => log(`  ${n}. ${url}`) }));
  const findings = runChecks(ctx);

  log('Measuring mobile speed with PageSpeed Insights');
  findings.push(...(await checkSpeed(pickSpeedPages(ctx), ctx.site, (url) => log(`  ${url}`))));

  if (input.competitors.length) log('Reading competitors');
  findings.push(...(await checkCompetitors(ctx, input, options.competitor ?? COMPETITOR_LIMITS, (url) => log(`  ${url}`))));

  return { scan: buildScanFile(ctx, findings, startedAt, new Date()), ctx };
}
