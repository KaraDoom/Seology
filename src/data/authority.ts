import { importsPrefix } from '../client.ts';
import { getJson, putJson, type Store } from '../store.ts';

/** How many websites link to a site, by the public count of Open PageRank. */
export interface Authority {
  askedAt: string;
  /** The month the counts are from. */
  asOf: string;
  sites: { domain: string; found: boolean; score: number | null; linkingSites: number | null }[];
}

const API = 'https://openpagerank.keywordseverywhere.com/v1/domains/bulk';
const key = (id: string) => importsPrefix(id).replace(/imports\/$/, 'authority.json');

export const loadAuthority = (store: Store, id: string) => getJson<Authority>(store, key(id));

/** Sends only the public domain names. */
export async function askAuthority(store: Store, id: string, sites: string[], outside: typeof fetch): Promise<void> {
  const token = process.env.OPEN_PAGERANK_KEY;
  if (!token) throw new Error('No Open PageRank key is set.');
  const domains = [...new Set(sites.map((s) => new URL(s).hostname.replace(/^www\./, '')))];
  const res = await outside(API, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ domains, include_history: false }), signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Open PageRank answered HTTP ${res.status}.${res.status === 403 ? ' A free key works from one internet address only, which you set in your account there. Hosting such as Vercel changes its address, so use this on your PC or VPS.' : ''}`);
  const answer = (await res.json()) as { as_of?: unknown; results?: { domain?: unknown; found?: unknown; open_page_rank?: unknown; referring_domains?: unknown }[] };
  const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
  const found = new Map((answer.results ?? []).map((r) => [String(r.domain), r]));
  await putJson(store, key(id), {
    askedAt: new Date().toISOString(), asOf: String(answer.as_of ?? '').slice(0, 10),
    sites: domains.map((domain) => {
      const r = found.get(domain);
      return { domain, found: r?.found === true, score: count(r?.open_page_rank), linkingSites: count(r?.referring_domains) };
    }),
  } satisfies Authority);
}
