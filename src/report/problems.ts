import type { Confidence, Finding, Severity } from '../types.ts';
import { explain, KNOWLEDGE, type Explanation } from './knowledge.ts';

export interface ProblemItem {
  url: string;
  message: string;
  evidence: string;
  severity: Severity;
  confidence: Confidence;
}

/** One kind of problem with everything found about it. Its ref is what every claim must cite. */
export interface Problem extends Explanation {
  ref: string;
  check: string;
  severity: Severity;
  confidence: Confidence;
  message: string;
  items: ProblemItem[];
  /** Who wrote the words: this tool's own text, or an AI model whose text passed every check. */
  source: 'tool' | 'ai';
}

const SEVERITY: Severity[] = ['critical', 'high', 'medium', 'low'];
const CONFIDENCE: Confidence[] = ['high', 'medium', 'low'];
const CHECKS = Object.keys(KNOWLEDGE);

/** Puts findings of one check together and sorts them: most serious first, then most certain, then what comes first on Google's way in. */
export function groupProblems(findings: Finding[]): Problem[] {
  const groups = Map.groupBy(findings.filter((f) => f.status === 'problem'), (f) => f.check);
  return [...groups.values()]
    .map((same) => {
      const items = same
        .map(({ url, message, evidence, severity, confidence }) => ({ url, message, evidence, severity: severity!, confidence: confidence! }))
        .sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity) || CONFIDENCE.indexOf(a.confidence) - CONFIDENCE.indexOf(b.confidence));
      const worst = items[0]!;
      const { check } = same[0]!;
      return { ref: '', check, severity: worst.severity, confidence: worst.confidence, message: worst.message, source: 'tool' as const, ...explain(check), items };
    })
    .sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity)
      || CONFIDENCE.indexOf(a.confidence) - CONFIDENCE.indexOf(b.confidence)
      // KNOWLEDGE lists what keeps pages out of Google first.
      || CHECKS.indexOf(a.check) - CHECKS.indexOf(b.check))
    .map((p, i) => ({ ...p, ref: `P${i + 1}` }));
}

/** The first problems that need different work, so "broken page" and "link to that broken page" do not fill the list. */
export function topActions(problems: Problem[], count = 3): Problem[] {
  const out: Problem[] = [];
  const covered = new Set<string>();
  for (const p of problems) {
    if (out.length === count) break;
    if (out.some((o) => o.check === p.check)) continue;
    const pageFault = ['status_codes', 'broken_links', 'sitemap', 'redirects'].includes(p.check);
    if (pageFault && p.items.every((i) => covered.has(i.url))) continue;
    for (const i of p.items) covered.add(i.url);
    out.push(p);
  }
  return out;
}

const HIDES = new Set(['robots_txt', 'noindex', 'canonical', 'status_codes', 'redirects']);

/** Problems that can keep pages out of Google. Always shown, in the free report too. */
export function seriousProblems(problems: Problem[]): Problem[] {
  return problems.flatMap((p) => {
    const items = p.items.filter((i) => i.severity === 'critical' || (i.severity === 'high' && HIDES.has(p.check)));
    return items.length ? [{ ...p, items }] : [];
  });
}
