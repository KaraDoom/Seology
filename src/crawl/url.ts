const TRACKING = /^(utm_.*|gclid|gbraid|wbraid|fbclid|msclkid|mc_cid|mc_eid)$/i;
const ASSET = /\.(?:jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|rss|atom|woff2?|ttf|eot|mp3|mp4|webm|mov|avi|zip|gz|rar|7z|exe|dmg|pdf|docx?|xlsx?|pptx?|csv|ics|vcf)$/i;
const DOCUMENT = /\.(?:pdf|docx?|xlsx?|pptx?|csv|zip)$/i;
/** Addresses that do something when opened, rather than only show a page. */
const ACTION = /(?:[?&](?:add-to-cart|add_to_cart|remove_item|add_to_wishlist|replytocom)=)|\/(?:logout|log-out|signout|sign-out|wp-login\.php|wp-admin|unsubscribe)(?:[/?]|$)/i;

/** Turns a link into a full address without #fragment or ad tracking. null if it is not a web page. */
export function normalizeUrl(href: string, base?: string): string | null {
  let url: URL;
  try {
    url = new URL(href.trim(), base);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  url.username = '';
  url.password = '';
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

function siteKey(url: string): string {
  const u = new URL(url);
  // The port is ignored for normal sites so that http and https count as one site.
  const port = u.port ? `:${u.port}` : '';
  return u.hostname.replace(/^www\./, '') + port;
}

/** Same domain, treating www and non-www as one. Other subdomains are separate sites. */
export function sameSite(a: string, b: string): boolean {
  return siteKey(a) === siteKey(b);
}

/** True when two addresses differ only by http/https, www, or a trailing slash. */
export function sameAddress(a: string, b: string): boolean {
  const key = (s: string) => {
    const u = new URL(s);
    return siteKey(s) + u.pathname.replace(/\/+$/, '') + u.search;
  };
  return key(a) === key(b);
}

export const isAsset = (url: string) => ASSET.test(new URL(url).pathname);
export const isDocument = (url: string) => DOCUMENT.test(new URL(url).pathname);
export const isAction = (url: string) => ACTION.test(url);

/** Localhost and private network addresses, which outside services cannot reach. */
export function isPrivateHost(url: string): boolean {
  const h = new URL(url).hostname.replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') ||
    (/^[\d.]+$/.test(h) && /^(?:127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(h)) ||
    h === '::1' || /^f[cde]/i.test(h) && h.includes(':')
  );
}

/** Pages people rarely expect to find through Google, such as the privacy policy or basket. */
export function isUtilityPage(url: string): boolean {
  return /\/(?:privacy|cookies?|terms|legal|disclaimer|imprint|impressum|cart|basket|checkout|account|my-account|login|register|search|thank-?you|thanks)(?:[-_/.a-z]*)$/i.test(
    new URL(url).pathname,
  );
}
