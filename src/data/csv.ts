import type { Finding } from '../types.ts';
export interface Table {
  /** Lower case column names. */
  columns: string[];
  rows: string[][];
}

/** Google Ads and Excel sometimes save as UTF-16. */
export function decode(file: Buffer): string {
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder('utf-16le').decode(file);
  if (file[0] === 0xfe && file[1] === 0xff) return new TextDecoder('utf-16be').decode(file);
  return new TextDecoder().decode(file);
}

function split(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === separator) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows;
}

/**
 * Finds the real table in an export. Google puts titles, dates and "#" comments above the
 * column names, so the first row accepted by isHeader is where the table starts.
 */
export function readTable(text: string, isHeader: (columns: string[]) => boolean): Table | null {
  for (const separator of [',', '\t', ';']) {
    const all = split(text, separator);
    const at = all.findIndex((row) => row.length > 1 && isHeader(row.map((c) => c.toLowerCase())));
    if (at === -1) continue;
    const columns = all[at]!.map((c) => c.toLowerCase());
    const rows: string[][] = [];
    for (const row of all.slice(at + 1)) {
      if (row.every((c) => c === '')) {
        // Analytics can put a second table below a blank line. Only the first is wanted.
        if (rows.length) break;
        continue;
      }
      if (!row[0]!.startsWith('#')) rows.push(row);
    }
    return { columns, rows };
  }
  return null;
}

/** Reads 1,234 and 1.234,5 and 12.5% and £3.40. null when there is no number, such as "--". */
export function toNumber(text: string | undefined): number | null {
  if (!text) return null;
  const percent = text.includes('%');
  let t = text.replace(/[^\d.,-]/g, '');
  if (!/\d/.test(t)) return null;
  const comma = t.lastIndexOf(',');
  const dot = t.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) t = comma > dot ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', '');
  else if (comma >= 0) t = /^-?\d{1,3}(?:,\d{3})+$/.test(t) ? t.replaceAll(',', '') : t.replace(',', '.');
  else if (/^-?\d{1,3}(?:\.\d{3}){2,}$/.test(t)) t = t.replaceAll('.', '');
  const n = Number(t);
  return Number.isFinite(n) ? (percent ? n / 100 : n) : null;
}

/** Findings as a table for a spreadsheet. A cell that could run as a formula is made plain text. */
export function findingsCsv(findings: Finding[]): string {
  const cell = (value: string | null) => {
    const text = value ?? '';
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  const rows = findings.map((f) => [f.status.replace('_', ' '), f.severity, f.confidence, f.check, f.url, f.message, f.evidence]);
  // The mark at the start tells Excel that this is UTF-8.
  return `\uFEFF${[['Status', 'Severity', 'Confidence', 'Check', 'URL', 'Finding', 'Evidence'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
