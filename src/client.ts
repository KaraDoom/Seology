import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { LIMITS } from './config.ts';
import { normalizeUrl } from './crawl/url.ts';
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

/** "boiler repair leeds = 14" or "boiler repair leeds = none". null when it does not fit. */
export function parseRanking(text: string, date: string): ObservedRanking | null {
  const match = /^(.+?)\s*=\s*(\d{1,3}|none)$/i.exec(text.trim());
  if (!match) return null;
  const position = /none/i.test(match[2]!) ? null : Number(match[2]);
  return position === 0 ? null : { search: match[1]!, position, date };
}

export const clientName = (siteUrl: string) => new URL(siteUrl).host.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();

/** Checks a client file, because it can be edited by hand. */
export function checkInput(value: unknown): ClientInput {
  const v = (value ?? {}) as Partial<ClientInput>;
  const text = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
  const texts = (x: unknown): x is string[] => Array.isArray(x) && x.every(text);
  const wrong: string[] = [];
  if (!text(v.siteUrl) || !parseSite(v.siteUrl)) wrong.push('siteUrl must be a web address');
  if (!text(v.businessType)) wrong.push('businessType is missing');
  if (!text(v.city)) wrong.push('city is missing');
  if (!texts(v.targetSearches)) wrong.push('targetSearches must be a list of searches');
  if (!texts(v.competitors) || !v.competitors.every(parseSite)) wrong.push('competitors must be a list of web addresses');
  else if (v.competitors.length > LIMITS.competitors) wrong.push(`at most ${LIMITS.competitors} competitors are allowed`);
  const rankings = v.observedRankings;
  if (!Array.isArray(rankings) || !rankings.every((r) => r && text(r.search) && text(r.date) && (r.position === null || (Number.isInteger(r.position) && r.position > 0)))) {
    wrong.push('observedRankings must be a list of { search, position, date }');
  }
  if (wrong.length) throw new Error(`The client file has mistakes:\n  - ${wrong.join('\n  - ')}`);
  const ok = v as ClientInput;
  return { ...ok, siteUrl: parseSite(ok.siteUrl)!, competitors: ok.competitors.map((c) => parseSite(c)!), permissionConfirmed: v.permissionConfirmed === true };
}

export async function saveClient(root: string, input: ClientInput): Promise<string> {
  const dir = path.join(root, clientName(input.siteUrl));
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'client.json');
  // "wx" refuses to overwrite an existing client.
  await writeFile(file, `${JSON.stringify(input, null, 2)}\n`, { flag: 'wx' });
  return file;
}

export async function loadClient(root: string, name: string): Promise<{ dir: string; input: ClientInput }> {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`"${name}" is not a client name. Use the name shown after "new", such as example-com.`);
  const dir = path.join(root, name);
  let raw: string;
  try {
    raw = await readFile(path.join(dir, 'client.json'), 'utf8');
  } catch {
    const names = await listClients(root);
    throw new Error(`There is no client "${name}". ${names.length ? `Clients: ${names.join(', ')}` : 'Create one with the "new" command.'}`);
  }
  let value: unknown;
  try {
    value = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error(`client.json is not valid JSON: ${(err as Error).message}`);
  }
  return { dir, input: checkInput(value) };
}

export async function listClients(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}
