import { gunzipSync } from 'node:zlib';
import { LIMITS } from '../config.ts';
import type { SitemapInfo } from '../types.ts';
import type { Fetcher, Gate } from './fetcher.ts';
import { decodeEntities } from './page.ts';
import { normalizeUrl, sameSite } from './url.ts';

/** Reads the sitemaps named in robots.txt, or /sitemap.xml when none are named. */
export async function loadSitemap(origin: string, named: string[], fetcher: Fetcher, gate: Gate): Promise<SitemapInfo> {
  const queue = named.length ? [...named] : [new URL('/sitemap.xml', origin).href];
  const seen = new Set<string>();
  const urls = new Set<string>();
  const info: SitemapInfo = { found: false, files: [], errors: [], urls: [] };

  while (queue.length) {
    const url = normalizeUrl(queue.shift()!, origin);
    if (!url || seen.has(url)) continue;
    if (seen.size >= LIMITS.sitemapFiles) {
      info.errors.push(`only the first ${LIMITS.sitemapFiles} sitemap files were read`);
      break;
    }
    seen.add(url);
    if (!sameSite(url, origin)) {
      info.errors.push(`${url}: on another domain, so it was not read`);
      continue;
    }
    if (!(await gate(url))) {
      info.errors.push(`${url}: robots.txt does not allow this tool to read it`);
      continue;
    }
    const res = await fetcher.get(url, gate);
    if (res.error || res.redirectProblem || res.status !== 200) {
      info.errors.push(`${url}: ${res.error ?? res.redirectProblem ?? `HTTP ${res.status}`}`);
      continue;
    }
    let xml: string;
    try {
      const zipped = res.body[0] === 0x1f && res.body[1] === 0x8b;
      xml = (zipped ? gunzipSync(res.body, { maxOutputLength: 60_000_000 }) : res.body).toString('utf8');
    } catch {
      info.errors.push(`${url}: the compressed file could not be opened`);
      continue;
    }
    const isIndex = /<(?:\w+:)?sitemapindex[\s>]/i.test(xml);
    if (!isIndex && !/<(?:\w+:)?urlset[\s>]/i.test(xml)) {
      info.errors.push(`${url}: this is not a sitemap file`);
      continue;
    }
    info.found = true;
    info.files.push(url);
    // Plain <loc> only: image and video sitemaps use prefixed names for media files.
    for (const match of xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/gi)) {
      const loc = decodeEntities(match[1]!.trim());
      if (isIndex) {
        queue.push(loc);
        continue;
      }
      const page = normalizeUrl(loc);
      if (page) urls.add(page);
      if (urls.size >= LIMITS.sitemapUrls) break;
    }
  }
  if (urls.size >= LIMITS.sitemapUrls) info.errors.push(`only the first ${LIMITS.sitemapUrls} addresses were read`);
  info.urls = [...urls];
  return info;
}
