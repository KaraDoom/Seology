import type { ClientData } from '../data/import.ts';
import { linkSection } from '../data/links.ts';
import { buildSections } from '../data/sections.ts';
import type { ScanFile } from '../output.ts';
import type { Report } from './html.ts';
import { groupProblems, type Problem } from './problems.ts';
import { rejectReason } from './validate.ts';

export function buildReport(scan: ScanFile, data: ClientData, now = new Date()): Report {
  const site = scan.coverage.site;
  const sections = [...buildSections(data, site), linkSection(data.links, scan)];
  const seen = Object.values(data.links).some(Boolean);
  const findings = [...scan.findings.filter((f) => !(seen && f.check === 'backlinks')), ...sections.flatMap((s) => s.findings)];
  return {
    createdAt: now.toISOString(), scannedAt: scan.startedAt, approvedAt: null, site,
    pagesRead: scan.coverage.pagesRead, input: scan.input,
    problems: groupProblems(findings),
    passed: findings.filter((f) => f.status === 'passed'),
    notChecked: findings.filter((f) => f.status === 'not_checked'),
    sections, ai: null,
  };
}

/** You may edit the wording freely, but promises and certainty are still refused. */
export function wordingFaults(problems: Problem[]): string[] {
  return problems.flatMap((p) => {
    const reason = rejectReason(p, [p.message, p.title, p.explanation, p.likelyReason, p.action].join('\n'));
    return reason ? [`${p.ref} (${p.title}) ${reason}`] : [];
  });
}

/** Lifts the DRAFT mark, unless the wording breaks a rule. */
export function approve(report: Report, now = new Date()): Report {
  const faults = wordingFaults(report.problems);
  if (faults.length) throw new Error(`The report was not approved. Correct the wording first: ${faults.join('; ')}.`);
  return { ...report, approvedAt: now.toISOString() };
}
