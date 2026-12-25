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
  /** For hosting that ends work after a set time. The scan then skips what does not fit and says so. */
  timeMs?: number;
}

/** Part of the set time for the client's own site. Speed and competitors share the rest. */
const OWN_SITE = 0.6;

export async function scan(input: ClientInput, options: ScanOptions = {}): Promise<{ scan: ScanFile; ctx: Context }> {
  if (!input.permissionConfirmed) throw new Error('This client has not been marked as having given permission, so the site was not scanned.');
  const log = options.log ?? (() => {});
  const startedAt = new Date();
  const until = (share: number) => (options.timeMs ? { stopAt: startedAt.getTime() + options.timeMs * share } : {});
  const limits = { ...(options.client ?? CLIENT_LIMITS), ...until(OWN_SITE) };
  const rivals = { ...(options.competitor ?? COMPETITOR_LIMITS), ...until(1) };

  log(`Reading ${input.siteUrl} (up to ${limits.maxPages} pages, one at a time)`);
  const ctx = buildContext(input, await crawl(input.siteUrl, { limits, onPage: (n, url) => log(`  ${n}. ${url}`) }));
  const findings = runChecks(ctx);

  log('Measuring mobile speed with PageSpeed Insights');
  if (input.competitors.length) log('Reading competitors');
  // These ask different servers, so they can run side by side.
  const [speed, competitors] = await Promise.all([
    checkSpeed(pickSpeedPages(ctx), ctx.site, (url) => log(`  Speed of ${url}`), rivals.stopAt),
    checkCompetitors(ctx, input, rivals, (url) => log(`  ${url}`)),
  ]);
  findings.push(...speed, ...competitors);

  return { scan: buildScanFile(ctx, findings, startedAt, new Date()), ctx };
}
