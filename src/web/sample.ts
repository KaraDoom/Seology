import { problem } from '../checks/context.ts';
import { noData } from '../data/import.ts';
import type { ScanFile } from '../output.ts';
import type { Report } from '../report/html.ts';
import { buildReport } from '../report/report.ts';
import type { Finding } from '../types.ts';

const SITE = 'https://harbour-plumbing.example/';
const at = (path: string) => new URL(path, SITE).href;
const passed = (check: string, message: string, evidence: string): Finding => ({ check, status: 'passed', url: SITE, message, evidence, severity: null, confidence: 'high' });
const unknown = (check: string, evidence: string): Finding => ({ check, status: 'not_checked', url: SITE, message: 'This could not be checked.', evidence, severity: null, confidence: null });

const FINDINGS: Finding[] = [
  problem('noindex', at('/boiler-repair'), 'high', 'high', 'This page tells Google not to show it.', '<meta name="robots" content="noindex">'),
  problem('canonical', at('/drains'), 'high', 'high', 'This page names another page as its main version.', 'rel="canonical" points to the start page'),
  problem('target_searches', SITE, 'high', 'medium', 'No page has the words of this search in its title or main heading.', '“emergency plumber” was found on 0 of 14 pages'),
  problem('titles', at('/contact'), 'medium', 'high', 'Several pages share one title.', '“Home” is the title of 4 pages'),
  problem('mobile_speed', SITE, 'medium', 'medium', 'The page is slow on a phone, which costs visitors and can hold back ranking a little.', 'Mobile score 41 of 100 in one lab test; main content visible: 5.9 s'),
  problem('contact_details', SITE, 'medium', 'medium', 'Two different phone numbers are shown.', 'One in the page text and another in the structured data'),
  problem('descriptions', at('/drains'), 'low', 'high', 'Some pages have no description.', '6 of 14 pages'),
  passed('status_codes', 'Every page that was visited loads.', '14 pages answered HTTP 200'),
  passed('robots_txt', 'robots.txt does not keep Google away from known pages.', '14 pages compared with robots.txt'),
  unknown('google_business_profile', 'The Google Business Profile is not part of the website. For local searches it often matters a lot, so look at it by hand.'),
  unknown('reviews', 'Reviews on Google and other sites are not part of this scan.'),
];

/** A report about a business that does not exist, to show on the public website. */
export const SAMPLE: Report = {
  ...buildReport({
    startedAt: '2026-01-05T09:00:00.000Z', pages: [], findings: FINDINGS,
    coverage: { site: SITE, pagesRead: 14 },
    input: { siteUrl: SITE, businessType: 'plumber', city: 'a made-up town', targetSearches: ['emergency plumber'], competitors: [], observedRankings: [], permissionConfirmed: true },
  } as unknown as ScanFile, noData()),
  approvedAt: '2026-01-05T09:00:00.000Z', example: true,
};
