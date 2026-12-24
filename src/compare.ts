import type { ScanFile } from './output.ts';
import type { Finding } from './types.ts';

export interface Comparison {
  fixed: Finding[];
  still: Finding[];
  added: Finding[];
  /** Gone from the list, but not proven fixed. */
  unknown: { finding: Finding; reason: string }[];
}

/** These are about addresses, not page content, so the address itself disappears once they are fixed. */
const ADDRESS_CHECKS = new Set(['broken_links', 'status_codes', 'redirects', 'sitemap', 'robots_txt', 'internal_links']);

const key = (f: Finding) => `${f.check}|${f.url}|${f.message}`;

/** Compares two scans. A problem only counts as fixed when the new scan looked at it again. */
export function compareScans(before: ScanFile, after: ScanFile): Comparison {
  const problems = (s: ScanFile) => s.findings.filter((f) => f.status === 'problem');
  const now = new Map(problems(after).map((f) => [key(f), f]));
  const then = new Set(problems(before).map(key));
  const read = new Set(after.pages.filter((p) => p.title !== null || p.words !== null).map((p) => p.url));
  const ran = new Set(after.findings.filter((f) => f.status !== 'not_checked').map((f) => f.check));
  const complete = !after.coverage.stoppedEarly && !after.coverage.knownPagesNotVisited.length;
  const site = after.coverage.site;

  const out: Comparison = { fixed: [], still: [], added: problems(after).filter((f) => !then.has(key(f))), unknown: [] };
  for (const finding of problems(before)) {
    const again = now.get(key(finding));
    const unsure = (reason: string) => out.unknown.push({ finding, reason });
    if (again) out.still.push(again);
    else if (!ran.has(finding.check)) unsure('This check could not be made in the new scan.');
    else if (finding.url === site || finding.check.startsWith('competitor_')) {
      if (complete || read.has(finding.url)) out.fixed.push(finding);
      else unsure('The new scan did not cover the whole site.');
    } else if (ADDRESS_CHECKS.has(finding.check)) {
      if (complete) out.fixed.push(finding);
      else unsure('The new scan did not cover the whole site.');
    } else if (read.has(finding.url)) out.fixed.push(finding);
    else unsure('This page was not read in the new scan.');
  }
  return out;
}
