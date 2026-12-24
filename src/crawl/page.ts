import { parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { normalizeUrl } from './url.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export interface PageData {
  title: string | null;
  description: string | null;
  /** Exact text of each noindex instruction found. Empty means none. */
  noindex: string[];
  canonicals: string[];
  headings: { level: number; text: string }[];
  links: { url: string; text: string; inNav: boolean }[];
  images: { src: string; alt: string | null }[];
  telLinks: string[];
  addressTags: string[];
  structuredData: { nodes: Record<string, unknown>[]; errors: string[]; microdataTypes: string[] };
  /** All text a visitor sees. */
  text: string;
  /** The same, without menus, header and footer. */
  mainText: string;
  words: number;
  /** True when the page looks empty until JavaScript runs. */
  needsJavaScript: boolean;
}

const HIDDEN = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'head', 'title', 'select', 'datalist']);
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'cite', 'code', 'em', 'font', 'i', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'wbr']);
const FRAME = new Set(['nav', 'header', 'footer', 'aside']);

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

export function countWords(text: string): number {
  let count = 0;
  for (const part of segmenter.segment(text)) if (part.isWordLike) count++;
  return count;
}

export const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

export function decodeEntities(text: string): string {
  const node = parseFragment(text).childNodes[0];
  return node && 'value' in node ? node.value : text;
}

const isElement = (node: Node): node is Element => 'tagName' in node;
const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value ?? null;

/** Visits every node without recursion, so a deliberately deep page cannot crash the tool. */
function walk(root: Node, enter: (node: Node) => boolean | void, leave?: (node: Node) => void) {
  const stack: { node: Node; done: boolean }[] = [{ node: root, done: false }];
  while (stack.length) {
    const top = stack.pop()!;
    if (top.done) {
      leave?.(top.node);
      continue;
    }
    const goInside = enter(top.node) !== false;
    stack.push({ node: top.node, done: true });
    if (goInside && 'childNodes' in top.node) {
      for (let i = top.node.childNodes.length - 1; i >= 0; i--) stack.push({ node: top.node.childNodes[i]!, done: false });
    }
  }
}

function isHidden(el: Element): boolean {
  return HIDDEN.has(el.tagName) || attr(el, 'hidden') !== null || /display\s*:\s*none/i.test(attr(el, 'style') ?? '');
}

/** Text with spaces between blocks, so two list items never join into one word. */
function textOf(root: Node, skip?: (el: Element) => boolean): string {
  const out: string[] = [];
  walk(
    root,
    (node) => {
      if (node.nodeName === '#text' && 'value' in node) out.push(node.value);
      if (!isElement(node)) return;
      if (node !== root && (isHidden(node) || skip?.(node))) return false;
      if (!INLINE.has(node.tagName)) out.push(' ');
    },
    (node) => {
      if (isElement(node) && !INLINE.has(node.tagName)) out.push(' ');
    },
  );
  return squash(out.join(''));
}

/** Text inside a link or heading, using image descriptions where there are no words. */
function labelOf(el: Element): string {
  const text = textOf(el);
  if (text) return text;
  let alt = attr(el, 'aria-label') ?? '';
  walk(el, (node) => {
    if (isElement(node) && node.tagName === 'img') alt ||= attr(node, 'alt') ?? '';
  });
  return squash(alt);
}

function decodeBody(body: Buffer, contentType: string): string {
  const named =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 2048).toString('latin1'))?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(named).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

/** noindex rules that apply to Google. "none" means noindex plus nofollow. */
function noindexRules(value: string): boolean {
  return value.toLowerCase().split(',').some((rule) => ['noindex', 'none'].includes(rule.trim()));
}

function headerNoindex(header: string | null): string[] {
  if (!header) return [];
  // A header may name a crawler first: "googlebot: noindex". Rules for other crawlers do not count.
  let bot = '';
  const found = header.split(',').some((part) => {
    const named = /^\s*([\w-]+)\s*:\s*(.*)$/.exec(part);
    let rule = part;
    if (named && !/^(?:unavailable_after|max-)/i.test(named[1]!)) {
      bot = named[1]!.toLowerCase();
      rule = named[2]!;
    }
    return (bot === '' || bot === 'googlebot') && noindexRules(rule);
  });
  return found ? [`X-Robots-Tag: ${header}`] : [];
}

function flattenJsonLd(value: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const queue: unknown[] = [value];
  while (queue.length && out.length < 500) {
    const item = queue.shift();
    if (Array.isArray(item)) queue.push(...item);
    else if (item && typeof item === 'object') {
      if ('@type' in item) out.push(item as Record<string, unknown>);
      queue.push(...Object.values(item).filter((v) => v && typeof v === 'object'));
    }
  }
  return out;
}

export function readPage(body: Buffer, headers: Headers, url: string): PageData {
  const doc = parse(decodeBody(body, headers.get('content-type') ?? ''));
  const data: PageData = {
    title: null, description: null, noindex: headerNoindex(headers.get('x-robots-tag')), canonicals: [],
    headings: [], links: [], images: [], telLinks: [], addressTags: [],
    structuredData: { nodes: [], errors: [], microdataTypes: [] },
    text: '', mainText: '', words: 0, needsJavaScript: false,
  };
  let base = url;
  let baseSeen = false;
  let bodyEl: Element | null = null;
  let scripts = 0;
  let appRoot = false;
  let frameDepth = 0;
  let svgDepth = 0;

  for (const match of (headers.get('link') ?? '').matchAll(/<([^>]+)>\s*;[^,]*rel="?canonical"?/gi)) {
    data.canonicals.push(normalizeUrl(match[1]!, url) ?? match[1]!);
  }

  walk(
    doc,
    (node) => {
      if (!isElement(node)) return;
      const tag = node.tagName;
      if (FRAME.has(tag)) frameDepth++;
      if (tag === 'svg') svgDepth++;
      if (tag === 'template') return false;
      if (tag === 'body') bodyEl = node;
      if (tag === 'base' && !baseSeen && attr(node, 'href')) {
        baseSeen = true;
        base = normalizeUrl(attr(node, 'href')!, url) ?? url;
      }
      if (tag === 'title' && !svgDepth) data.title ??= squash(node.childNodes.map((c) => ('value' in c ? c.value : '')).join(''));
      if (tag === 'meta') {
        const name = (attr(node, 'name') ?? '').toLowerCase();
        const content = attr(node, 'content') ?? '';
        if (name === 'description') data.description ??= squash(content);
        if ((name === 'robots' || name === 'googlebot') && noindexRules(content)) {
          data.noindex.push(`<meta name="${name}" content="${content}">`);
        }
      }
      if (tag === 'link' && (attr(node, 'rel') ?? '').toLowerCase().split(/\s+/).includes('canonical')) {
        const href = attr(node, 'href') ?? '';
        data.canonicals.push((href && normalizeUrl(href, base)) || href);
      }
      const itemType = attr(node, 'itemtype');
      if (itemType) data.structuredData.microdataTypes.push(itemType.split('/').pop() ?? itemType);
      if (tag === 'script') {
        if ((attr(node, 'type') ?? '').toLowerCase() === 'application/ld+json') {
          const json = node.childNodes.map((c) => ('value' in c ? c.value : '')).join('');
          try {
            data.structuredData.nodes.push(...flattenJsonLd(JSON.parse(json)));
          } catch (err) {
            data.structuredData.errors.push(err instanceof Error ? err.message : 'invalid JSON');
          }
        } else scripts++;
        return;
      }
      if (['root', 'app', '__next', '__nuxt', '___gatsby'].includes(attr(node, 'id') ?? '') || tag === 'app-root') appRoot = true;
      if (/^h[1-6]$/.test(tag)) data.headings.push({ level: Number(tag[1]), text: labelOf(node) });
      if (tag === 'address') data.addressTags.push(textOf(node));
      if (tag === 'img') {
        const tiny = attr(node, 'width') === '1' || attr(node, 'height') === '1';
        const decorative = attr(node, 'aria-hidden') === 'true' || attr(node, 'role') === 'presentation';
        if (!tiny) data.images.push({ src: attr(node, 'src') ?? attr(node, 'data-src') ?? '', alt: attr(node, 'alt') ?? (decorative ? '' : null) });
      }
      if (tag === 'a') {
        const href = (attr(node, 'href') ?? '').trim();
        if (/^tel:/i.test(href)) data.telLinks.push(decodeURIComponentSafe(href.slice(4)));
        else if (href && !href.startsWith('#')) {
          const to = normalizeUrl(href, base);
          if (to) data.links.push({ url: to, text: labelOf(node), inNav: frameDepth > 0 });
        }
      }
    },
    (node) => {
      if (!isElement(node)) return;
      if (FRAME.has(node.tagName)) frameDepth--;
      if (node.tagName === 'svg') svgDepth--;
    },
  );

  if (bodyEl) {
    data.text = textOf(bodyEl);
    data.mainText = textOf(bodyEl, (el) => FRAME.has(el.tagName));
  }
  data.words = countWords(data.mainText);
  const visible = countWords(data.text);
  data.needsJavaScript = scripts > 0 && (visible < 10 || (appRoot && visible < 40));
  return data;
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text).trim();
  } catch {
    return text.trim();
  }
}
