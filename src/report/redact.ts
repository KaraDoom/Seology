import { findPhones, STREET, POSTCODE } from '../checks/business.ts';

const EMAIL = /[\w.+%-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/gi;
const TITLED_NAME = /\b(?:Mr|Mrs|Ms|Miss|Dr|Prof)\.? \p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+)?/gu;
const PERSON_PAGE = /(\/(?:team|our-team|staff|people|author|authors|meet-the-team)\/)[^/\s"',;)]+/gi;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Takes personal data out of text before it goes to an AI model, and hides whose site it is.
 * Site names are put back afterwards. Everything else stays out.
 *
 * It cannot recognise every person's name. The "privateWords" list in client.json covers the rest.
 */
export class Redactor {
  #hosts: [name: string, stand: string][] = [];
  #words: RegExp | null;

  constructor(site: string, competitors: string[], privateWords: string[] = []) {
    this.#hosts.push([new URL(site).host.replace(/^www\./, ''), 'client.example']);
    competitors.forEach((c, i) => this.#hosts.push([new URL(c).host.replace(/^www\./, ''), `competitor-${i + 1}.example`]));
    const words = privateWords.map((w) => w.trim()).filter(Boolean);
    this.#words = words.length ? new RegExp(words.map(escape).join('|'), 'gi') : null;
  }

  clean(text: string): string {
    let t = text;
    if (this.#words) t = t.replace(this.#words, '[private]');
    t = t.replace(EMAIL, '[email]');
    for (const [name, stand] of this.#hosts) t = t.replace(new RegExp(`(?<![\\w.-])(?:www\\.)?${escape(name)}(?![\\w-])`, 'gi'), stand);
    // What follows "?" in an address can hold names, emails and booking numbers.
    t = t.replace(/(https?:\/\/[^\s?"'<>]+)\?[^\s"'<>),;]*/gi, '$1');
    t = t.replace(PERSON_PAGE, '$1[person]').replace(TITLED_NAME, '[name]');
    t = t.replace(new RegExp(STREET, 'g'), '[address]').replace(new RegExp(POSTCODE, 'g'), '[address]');
    for (const phone of findPhones(t)) t = t.replaceAll(phone, '[phone]');
    return t;
  }

  restore(text: string): string {
    return this.#hosts.reduce((t, [name, stand]) => t.replaceAll(stand, name), text);
  }
}
