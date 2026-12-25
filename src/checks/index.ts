import type { Finding } from '../types.ts';
import { contact, structuredData } from './business.ts';
import { descriptions, duplicatePages, headings, targetSearches, thinPages, titles } from './content.ts';
import { list, notChecked, plural, type Check, type Context } from './context.ts';
import { imageAlt } from './images.ts';
import { canonicals, noindex, robotsTxt, sitemap } from './indexing.ts';
import { brokenLinks, internalLinks, redirects, statusCodes } from './links.ts';

export const CHECKS: Check[] = [
  robotsTxt, noindex, canonicals, sitemap, statusCodes, redirects, brokenLinks, internalLinks,
  targetSearches, titles, descriptions, headings, thinPages, duplicatePages, imageAlt, structuredData, contact,
];

/** Things that matter for ranking and that this scan has no way to see. */
const OUT_OF_REACH: [string, string][] = [
  ['actually_indexed', 'A scan shows whether Google is able to index a page, not whether it has. Search Console shows that.'],
  ['google_business_profile', 'The Google Business Profile is not part of the website. For local searches it often matters a lot, so look at it by hand.'],
  ['reviews', 'Reviews on Google and other sites are not part of this scan.'],
  ['backlinks', 'A scan cannot see which other websites link here. Upload the Links export from Search Console to add them.'],
  ['outbound_links', 'Links to other websites were not tested, because the scan stays on the client\'s domain.'],
];

export const TITLES: Record<string, string> = {
  ...Object.fromEntries(CHECKS.map((c) => [c.id, c.title])),
  coverage: 'Pages covered by this scan',
  javascript: 'Pages that need JavaScript',
  mobile_speed: 'Mobile speed',
  competitor_services: 'Services competitors show',
  competitor_locations: 'Locations competitors show',
  competitor_content: 'Content competitors have',
  actually_indexed: 'Whether Google has indexed the pages',
  google_business_profile: 'Google Business Profile',
  reviews: 'Reviews',
  backlinks: 'Links from other websites',
  outbound_links: 'Links to other websites',
};

/** Runs every check. One that breaks is reported as not checked, and the others still run. */
export function runChecks(ctx: Context, checks: Check[] = CHECKS): Finding[] {
  const out: Finding[] = [];
  const { crawl, site } = ctx;
  if (crawl.stopped) out.push(notChecked('coverage', site, `The scan ended early: ${crawl.stopped}`));
  if (crawl.notVisited.length) {
    out.push(notChecked('coverage', site, `${plural(crawl.notVisited.length, 'known page')} not visited: ${list(crawl.notVisited)}`));
  }
  const byUs = crawl.blockedForUs.filter((u) => !crawl.blockedForGoogle.includes(u));
  if (byUs.length) out.push(notChecked('coverage', site, `robots.txt does not allow this tool to visit: ${list(byUs)}`));
  if (crawl.filesNotVisited) out.push(notChecked('coverage', site, `${plural(crawl.filesNotVisited, 'linked file')} (such as PDFs) not tested`));
  for (const page of ctx.read.filter((p) => p.data.needsJavaScript)) {
    out.push(notChecked('javascript', page.url, 'The page is nearly empty until JavaScript runs, so its content, links and images were not checked.'));
  }
  for (const check of checks) {
    try {
      out.push(...check.run(ctx));
    } catch (err) {
      out.push(notChecked(check.id, site, `The check failed: ${err instanceof Error ? err.message : String(err)}`));
    }
  }
  // A clean result on part of a site says less than one on the whole site.
  if (crawl.notVisited.length || crawl.stopped) {
    for (const f of out) if (f.status === 'passed' && f.confidence === 'high') f.confidence = 'medium';
  }
  for (const [id, reason] of OUT_OF_REACH) out.push(notChecked(id, site, reason));
  return out;
}
