import { LIMITS, OUT_OF_TIME } from './config.ts';
import { list, notChecked, passed, problem, tidy, type Context } from './checks/context.ts';
import { describeError } from './crawl/fetcher.ts';
import { isPrivateHost, isUtilityPage } from './crawl/url.ts';
import type { Finding } from './types.ts';

const API = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const ID = 'mobile_speed';

const METRICS: [string, string][] = [
  ['largest-contentful-paint', 'main content visible'],
  ['total-blocking-time', 'page frozen while loading'],
  ['cumulative-layout-shift', 'layout movement'],
];

interface PsiAnswer {
  error?: { message?: string };
  lighthouseResult?: {
    runtimeError?: { message?: string };
    categories?: { performance?: { score?: number | null } };
    audits?: Record<string, { displayValue?: string } | undefined>;
  };
}

/** The start page, then the pages the site itself links to most. */
export function pickSpeedPages(ctx: Context): string[] {
  const count = new Map<string, number>();
  for (const [url, from] of ctx.linkedFrom) {
    const to = ctx.resolve(url);
    count.set(to, (count.get(to) ?? 0) + from.size);
  }
  return ctx.read
    .filter((p) => p === ctx.home || (!p.data.noindex.length && !isUtilityPage(p.url)))
    .sort((a, b) => Number(b === ctx.home) - Number(a === ctx.home) || (count.get(b.url) ?? 0) - (count.get(a.url) ?? 0))
    .slice(0, LIMITS.speedPages)
    .map((p) => p.url);
}

export async function checkSpeed(urls: string[], site: string, onPage?: (url: string) => void, stopAt = Infinity): Promise<Finding[]> {
  if (!urls.length) return [notChecked(ID, site, 'No page could be read.')];
  if (isPrivateHost(site)) return [notChecked(ID, site, 'Google cannot reach a site that only exists on this computer or network.')];
  const out: Finding[] = [];
  for (const url of urls) {
    const left = stopAt - Date.now();
    if (left < 5000) {
      out.push(notChecked(ID, site, `Skipped, because ${OUT_OF_TIME}: ${list(urls.slice(out.length))}`));
      break;
    }
    onPage?.(url);
    const finding = await checkOne(url, Math.min(120_000, left));
    out.push(finding);
    // A quota or key problem will be the same for every page.
    if (/HTTP (?:400|403|429)/.test(finding.evidence) && finding.status === 'not_checked') {
      const rest = urls.slice(out.length);
      if (rest.length) out.push(notChecked(ID, site, `Skipped after the refusal above: ${list(rest)}`));
      break;
    }
  }
  return out;
}

async function checkOne(url: string, timeoutMs: number): Promise<Finding> {
  const query = new URLSearchParams({ url, strategy: 'mobile', category: 'performance' });
  const key = process.env.PAGESPEED_API_KEY;
  try {
    const res = await fetch(`${API}?${query}`, {
      // Sent as a header so that the key never appears in an address or error message.
      headers: key ? { 'x-goog-api-key': key } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    const answer = (await res.json().catch(() => ({}))) as PsiAnswer;
    if (!res.ok) {
      const hint = res.status === 429 && !key ? ' Add a free PAGESPEED_API_KEY to .env; see README.md.' : '';
      return notChecked(ID, url, `PageSpeed Insights answered HTTP ${res.status}.${hint} ${tidy(answer.error?.message ?? '', 160)}`);
    }
    return readAnswer(url, answer);
  } catch (err) {
    return notChecked(ID, url, `PageSpeed Insights did not answer: ${describeError(err)}`);
  }
}

export function readAnswer(url: string, answer: PsiAnswer): Finding {
  const result = answer.lighthouseResult;
  if (result?.runtimeError?.message) return notChecked(ID, url, `Google could not test the page: ${result.runtimeError.message}`);
  const raw = result?.categories?.performance?.score;
  if (typeof raw !== 'number') return notChecked(ID, url, 'The answer from PageSpeed Insights had no score.');
  const score = Math.round(raw * 100);
  const details = METRICS.map(([id, label]) => [label, result?.audits?.[id]?.displayValue] as const).filter(([, v]) => v).map(([label, v]) => `${label}: ${v}`);
  const evidence = [`Mobile score ${score} of 100 in one lab test`, ...details].join('; ');
  if (score >= 90) return passed(ID, url, 'The page is fast on a phone.', evidence, 'medium');
  return problem(ID, url, score < 50 ? 'medium' : 'low', 'medium',
    score < 50 ? 'The page is slow on a phone, which costs visitors and can hold back ranking a little.' : 'The page could be faster on a phone.', evidence);
}
