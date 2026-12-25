import { esc } from '../report/html.ts';
import { SEVERITIES, total, type Counts } from '../summary.ts';
import type { Severity } from '../types.ts';

export const SEVERITY: Record<Severity, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
export const num = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 });
const share = (n: number, of: number) => `${of ? ((n / of) * 100).toFixed(2) : 0}%`;

/** Shown on hover and focus: the value first, then what it is. Lines are split by "|". */
export const tip = (...lines: string[]) => ` data-tip="${esc(lines.join('|'))}"`;

export const severityText = (c: Counts) => SEVERITIES.filter((s) => c[s]).map((s) => `${c[s]} ${SEVERITY[s].toLowerCase()}`).join(', ') || 'none';

export const legend = (items: [cls: string, name: string][]) => `<ul class="legend">${items.map(([cls, name]) => `<li><i class="${cls}"></i>${esc(name)}</li>`).join('')}</ul>`;
export const severityLegend = legend(SEVERITIES.map((s) => [`s-${s}`, SEVERITY[s]]));

/** One thin bar split by severity. "max" is what a full bar stands for. */
export const severityBar = (c: Counts, max = total(c)) =>
  `<span class="split" role="img" aria-label="${severityText(c)}" style="width:${share(total(c), max)}">${SEVERITIES.filter((s) => c[s]).map((s) => `<i class="s-${s}" style="flex-grow:${c[s]}"></i>`).join('')}</span>`;

/** The next round number, with half of it round too. */
function roundUp(n: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return Math.max(4, [1, 2, 4, 6, 8, 10].map((m) => m * size).find((m) => m >= n)!);
}

export interface Column {
  label: string;
  tip: string[];
  parts: { cls: string; value: number }[];
  href?: string;
  /** Written above the column. */
  value?: string;
}

/** Standing columns on one axis. */
export function columns(name: string, all: Column[]): string {
  const sum = (c: Column) => c.parts.reduce((n, p) => n + p.value, 0);
  const max = roundUp(Math.max(...all.map(sum)));
  return `<div class="columns" role="group" aria-label="${esc(name)}"><div class="grid" aria-hidden="true">${[max, max / 2, 0].map((n) => `<span>${num(n)}</span>`).join('')}</div><ol${all.length > 6 ? ' class="many"' : ''}>${all.map((c) => {
    const inner = `<span class="stack" style="height:${share(sum(c), max)}">${c.value ? `<b>${esc(c.value)}</b>` : ''}${c.parts.filter((p) => p.value).map((p) => `<i class="${p.cls}" style="flex-grow:${p.value}"></i>`).join('')}</span>`;
    const label = `aria-label="${esc(c.tip.join(', '))}"${tip(...c.tip)}`;
    return `<li>${c.href ? `<a href="${esc(c.href)}" ${label}>${inner}</a>` : `<span class="hit" tabindex="0" role="img" ${label}>${inner}</span>`}<small>${esc(c.label)}</small></li>`;
  }).join('')}</ol></div>`;
}

export interface Dot {
  x: number;
  y: number;
  strong: boolean;
  tip: string[];
}

/** Searches by position (left is best) and views (higher is more, each line ten times the one below). */
export function scatter(name: string, dots: Dot[], maxX: number): string {
  const top = Math.max(2, Math.ceil(Math.log10(Math.max(...dots.map((d) => d.y), 1))));
  const left = (x: number) => ((Math.min(x, maxX) - 1) / (maxX - 1)) * 100;
  const marks = [1, 10, 20, 30, 40, 50].filter((x) => x <= maxX);
  return `<div class="scatter" role="group" aria-label="${esc(name)}"><div class="grid" aria-hidden="true">${Array.from({ length: top + 1 }, (_, i) => `<span>${num(10 ** (top - i))}</span>`).join('')}</div>
<div class="plot"><span class="band" style="left:${left(8)}%;width:${left(20) - left(8)}%" aria-hidden="true"></span>${dots.map((d) => `<span class="dot${d.strong ? ' strong' : ''}" tabindex="0" role="img" aria-label="${esc(d.tip.join(', '))}" style="left:${left(d.x).toFixed(1)}%;bottom:${((Math.log10(Math.max(d.y, 1)) / top) * 100).toFixed(1)}%"${tip(...d.tip)}></span>`).join('')}</div>
<div class="axis" aria-hidden="true">${marks.map((x) => `<span style="left:${left(x)}%">${x}</span>`).join('')}</div></div>`;
}

/** Before and after for each row, on one shared scale. */
export function dumbbells(rows: { name: string; before: number; after: number }[]): string {
  const max = Math.max(...rows.flatMap((r) => [r.before, r.after]), 1);
  return `<ul class="bells">${rows.map((r) => {
    const [a, b] = [Math.min(r.before, r.after), Math.max(r.before, r.after)];
    return `<li tabindex="0"${tip(`${num(r.before)} before, ${num(r.after)} now`, r.name)}><span class="name">${esc(r.name)}</span><span class="track"><i class="line" style="left:${share(a, max)};width:${share(b - a, max)}"></i><i class="end" style="left:${share(r.before, max)}"></i><i class="end now" style="left:${share(r.after, max)}"></i></span><span class="num">${r.after >= r.before ? '+' : '−'}${num(Math.abs(r.after - r.before))}</span></li>`;
  }).join('')}</ul>`;
}

/** A score out of 100 on a bar. Google's own limits: 90 and up is good, below 50 is poor. */
export const meter = (score: number) => `<span class="meter ${score >= 90 ? 'good' : score >= 50 ? 'fair' : 'poor'}"><i style="width:${score}%"></i></span>`;
