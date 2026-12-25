import { LIMITS } from './config.ts';
import { normalizeUrl } from './crawl/url.ts';
import type { Report } from './report/html.ts';
import type { ScanFile } from './output.ts';
import { isEvery } from './schedule.ts';
import { getJson, putJson, type Store } from './store.ts';
import type { ClientInput, ObservedRanking } from './types.ts';

/** Accepts "example.com" as well as a full address. null when it is not a website. */
export function parseSite(text: string): string | null {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  const url = normalizeUrl(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  if (!url) return null;
  const host = new URL(url).hostname;
  return host.includes('.') || host === 'localhost' ? url : null;
}

/** "boiler repair leeds = 14", optionally followed by "on 2026-01-05". "none" means the site was not seen. */
export function parseRanking(text: string, today: string): ObservedRanking | null {
  const match = /^(.+?)\s*=\s*(\d{1,3}|none)(?:\s+on\s+(\d{4}-\d{2}-\d{2}))?$/i.exec(text.trim());
  if (!match) return null;
  const position = /none/i.test(match[2]!) ? null : Number(match[2]);
  const date = match[3] ?? today;
  return position === 0 || Number.isNaN(Date.parse(date)) ? null : { search: match[1]!, position, date };
}

export const rankingText = (r: ObservedRanking) => `${r.search} = ${r.position ?? 'none'} on ${r.date}`;

export const clientId = (siteUrl: string) => new URL(siteUrl).host.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
export const isClientId = (id: string) => /^[a-z0-9][a-z0-9-]{0,80}$/.test(id);

const lines = (text: string) => [...new Set(text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))];

/** Reads the client form. Returns every mistake at once, so nobody has to correct them one by one. */
export function readForm(form: Record<string, string>, today: string): { input: ClientInput; faults: string[] } {
  const get = (name: string) => (form[name] ?? '').trim();
  const faults: string[] = [];
  const siteUrl = parseSite(get('siteUrl'));
  if (!siteUrl) faults.push('Enter the client’s website, such as example.com.');
  if (!get('businessType')) faults.push('Enter the type of business.');
  if (!get('city')) faults.push('Enter the city.');
  const targetSearches = lines(get('targetSearches')).slice(0, 20);
  const competitors: string[] = [];
  for (const line of lines(get('competitors'))) {
    const url = parseSite(line);
    if (url) competitors.push(url);
    else faults.push(`“${line}” is not a web address.`);
  }
  if (competitors.length > LIMITS.competitors) faults.push(`Enter up to ${LIMITS.competitors} competitors.`);
  const observedRankings: ObservedRanking[] = [];
  for (const line of lines(get('observedRankings'))) {
    const ranking = parseRanking(line, today);
    if (ranking) observedRankings.push(ranking);
    else faults.push(`Write “${line}” as: search = position`);
  }
  const repoUrl = get('repoUrl').replace(/\.git$/, '').replace(/\/$/, '');
  if (repoUrl && !parseRepo(repoUrl)) faults.push('The GitHub address should look like https://github.com/owner/name.');
  const permissionConfirmed = get('permission') === 'yes';
  if (!permissionConfirmed) faults.push('Confirm that the client has given permission.');
  return {
    faults,
    input: { siteUrl: siteUrl ?? '', businessType: get('businessType'), city: get('city'), targetSearches, competitors, observedRankings, permissionConfirmed, privateWords: lines(get('privateWords')), repoUrl, ...(isEvery(form.scanEvery) && { scanEvery: form.scanEvery }) },
  };
}

export function parseRepo(url: string): { owner: string; name: string } | null {
  const match = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+)$/.exec(url);
  return match && !/^\.+$/.test(match[2]!) ? { owner: match[1]!, name: match[2]! } : null;
}

const base = (id: string) => {
  if (!isClientId(id)) throw new Error('That is not a client.');
  return `clients/${id}/`;
};

export const loadClient = (store: Store, id: string) => getJson<ClientInput>(store, `${base(id)}client.json`);
export const saveClient = (store: Store, id: string, input: ClientInput) => putJson(store, `${base(id)}client.json`, input);

export async function listClients(store: Store): Promise<string[]> {
  return (await store.list('clients/')).flatMap((k) => /^clients\/([^/]+)\/client\.json$/.exec(k)?.[1] ?? []);
}

/** Names of the dated folders, newest first. */
async function dated(store: Store, id: string, kind: 'scans' | 'reports', file: string): Promise<string[]> {
  const prefix = `${base(id)}${kind}/`;
  return (await store.list(prefix)).filter((k) => k.endsWith(`/${file}`)).map((k) => k.slice(prefix.length, -file.length - 1)).reverse();
}

export const stamp = (iso: string) => iso.slice(0, 19).replaceAll(':', '-');
export const isStamp = (text: string) => /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/.test(text);

export const listScans = (store: Store, id: string) => dated(store, id, 'scans', 'findings.json');
export const loadScan = (store: Store, id: string, name: string) => getJson<ScanFile>(store, `${base(id)}scans/${name}/findings.json`);
export const saveScan = (store: Store, id: string, scan: ScanFile) => putJson(store, `${base(id)}scans/${stamp(scan.startedAt)}/findings.json`, scan);

export const listReports = (store: Store, id: string) => dated(store, id, 'reports', 'report.json');
export const loadReport = (store: Store, id: string, name: string) => getJson<Report>(store, `${base(id)}reports/${name}/report.json`);
export const saveReport = (store: Store, id: string, name: string, report: Report) => putJson(store, `${base(id)}reports/${name}/report.json`, report);

export const importsPrefix = (id: string) => `${base(id)}imports/`;

/** Removes everything kept about a client. */
export async function deleteClient(store: Store, id: string): Promise<void> {
  for (const key of await store.list(base(id))) await store.delete(key);
}
