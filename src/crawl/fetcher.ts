import { LIMITS, OUT_OF_TIME, STOP_GRACE_MS, USER_AGENT, type CrawlLimits } from '../config.ts';
import type { Hop } from '../types.ts';
import { normalizeUrl, sameSite } from './url.ts';

export interface FetchResult {
  /** The last address that was requested. */
  url: string;
  hops: Hop[];
  status: number | null;
  headers: Headers;
  body: Buffer;
  /** Network failure or an answer that was too large. */
  error: string | null;
  /** Why following redirects ended before a page was reached. */
  redirectProblem: 'loop' | 'too_many' | 'offsite' | 'robots' | null;
}

export type Gate = (url: string) => Promise<boolean>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Makes one request at a time to one site, never faster than the set delay. */
export class Fetcher {
  delayMs: number;
  requests = 0;
  readonly limits: CrawlLimits;
  #nextAt = 0;

  constructor(limits: CrawlLimits) {
    this.limits = limits;
    this.delayMs = limits.delayMs;
  }

  /**
   * Follows redirects by hand, so each step is recorded, stays on the same site,
   * and is allowed by robots.txt (the gate).
   */
  async get(startUrl: string, gate: Gate = async () => true, method: 'GET' | 'HEAD' = 'GET'): Promise<FetchResult> {
    const hops: Hop[] = [];
    const seen = new Set([startUrl]);
    let url = startUrl;
    for (;;) {
      const res = await this.#request(url, method);
      const location = res.headers.get('location');
      if (res.status === null || res.status < 300 || res.status >= 400 || !location) {
        return { ...res, url, hops, redirectProblem: null };
      }
      const to = normalizeUrl(location, url);
      hops.push({ url, status: res.status, to: to ?? location });
      const stop = (redirectProblem: FetchResult['redirectProblem']) => ({ ...res, url, hops, redirectProblem });
      if (!to || !sameSite(to, startUrl)) return stop('offsite');
      if (seen.has(to)) return stop('loop');
      if (hops.length > LIMITS.redirectHops) return stop('too_many');
      if (!(await gate(to))) return stop('robots');
      seen.add(to);
      url = to;
    }
  }

  async #request(url: string, method: string): Promise<Omit<FetchResult, 'url' | 'hops' | 'redirectProblem'>> {
    const first = await this.#once(url, method);
    if (first.status !== 429 && first.status !== 503) return first;
    // The site asked us to slow down. Do so for the rest of the crawl, then try once more.
    const asked = Number(first.headers.get('retry-after'));
    if (asked * 1000 > LIMITS.maxCrawlDelayMs) return first;
    this.delayMs = Math.min(this.delayMs * 2, LIMITS.maxCrawlDelayMs);
    this.#nextAt = Math.max(this.#nextAt, Date.now() + (asked > 0 ? asked * 1000 : this.delayMs * 2));
    return this.#once(url, method);
  }

  async #once(url: string, method: string) {
    const wait = this.#nextAt - Date.now();
    const none = { status: null, headers: new Headers(), body: Buffer.alloc(0) };
    const left = (this.limits.stopAt ?? Infinity) + STOP_GRACE_MS - Date.now() - Math.max(0, wait);
    if (left <= 0) return { ...none, error: OUT_OF_TIME };
    if (wait > 0) await sleep(wait);
    this.requests++;
    try {
      const res = await fetch(url, {
        method,
        redirect: 'manual',
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5' },
        signal: AbortSignal.timeout(Math.min(this.limits.timeoutMs, left)),
      });
      const chunks: Uint8Array[] = [];
      let size = 0;
      let error: string | null = null;
      if (res.body) {
        for await (const chunk of res.body) {
          size += chunk.length;
          if (size > this.limits.maxBytes) {
            error = `the page is larger than ${Math.round(this.limits.maxBytes / 1e6)} MB`;
            break;
          }
          chunks.push(chunk);
        }
      }
      return { status: res.status, headers: res.headers, body: Buffer.concat(chunks), error };
    } catch (err) {
      return { ...none, error: describeError(err) };
    } finally {
      this.#nextAt = Date.now() + this.delayMs;
    }
  }
}

export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === 'TimeoutError') return 'the server took too long to answer';
  const cause = err.cause as { code?: string; message?: string } | undefined;
  if (cause?.code === 'ENOTFOUND') return 'the domain name was not found';
  return cause?.code || cause?.message || err.message;
}
