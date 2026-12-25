import { randomBytes } from 'node:crypto';
import { parseSite } from './client.ts';
import { getJson, putJson, type Store } from './store.ts';

/** What the owner enters for the public website. Nothing is filled in for them. */
export interface Website {
  published: boolean;
  /** The name of the business that offers the checks. */
  name: string;
  email: string;
  about: string;
  prices: { name: string; price: string; text: string }[];
  /** Company details that some countries require, such as an address or registration number. */
  legal: string;
}

export interface Enquiry {
  id: string;
  at: string;
  name: string;
  email: string;
  site: string;
  message: string;
}

export const EMPTY_WEBSITE: Website = { published: false, name: '', email: '', about: '', prices: [], legal: '' };
export const loadWebsite = async (store: Store): Promise<Website> => (await getJson<Website>(store, 'website.json')) ?? EMPTY_WEBSITE;
export const saveWebsite = (store: Store, site: Website) => putJson(store, 'website.json', site);

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const line = (text: string | undefined, max: number) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const block = (text: string | undefined, max: number) => (text ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
/** Kept in step with what a report may say. */
const PROMISE = /\bguarantee|\b(?:number|no\.?) ?(?:one|1)\b|#1\b|\bfirst page of google\b|\btop of google\b/i;

export function readWebsite(form: Record<string, string>): { site: Website; faults: string[] } {
  const faults: string[] = [];
  const prices = block(form.prices, 3000).split('\n').map((l) => l.trim()).filter(Boolean).flatMap((l) => {
    const [name = '', price = '', ...text] = l.split('=').map((x) => x.trim());
    if (name && price) return [{ name, price, text: text.join(' = ') }];
    faults.push(`Write “${l}” as: name = price = what is included`);
    return [];
  });
  const site: Website = { published: form.published === 'yes', name: line(form.name, 80), email: line(form.email, 200), about: block(form.about, 1500), prices: prices.slice(0, 6), legal: block(form.legal, 1500) };
  if (site.email && !EMAIL.test(site.email)) faults.push('That does not look like an email address.');
  if (site.published && !site.name) faults.push('Enter the name visitors should see before you publish.');
  if (site.published && !site.email) faults.push('Enter an email address before you publish, so visitors know who has their details.');
  if ([site.name, site.about, ...site.prices.flatMap((p) => [p.name, p.text])].some((t) => PROMISE.test(t))) faults.push('Leave out promises about rankings. Nobody can keep them, and the reports do not make them either.');
  return { site, faults };
}

const KEEP_DAYS = 365;
const MOST = 200;
const PER_DAY = 30;
const DAY_MS = 24 * 60 * 60_000;

/** Enquiries, newest first. Those older than a year are left out, and gone at the next change. */
export async function listEnquiries(store: Store): Promise<Enquiry[]> {
  return ((await getJson<Enquiry[]>(store, 'enquiries.json')) ?? []).filter((e) => Date.now() - Date.parse(e.at) < KEEP_DAYS * DAY_MS);
}

/** Returns what is wrong with the form, or nothing when it was kept. */
export async function addEnquiry(store: Store, form: Record<string, string>): Promise<string[]> {
  // People do not see this field. Programs that fill in every form do.
  if (form.company) return [];
  const faults: string[] = [];
  const site = parseSite(form.site ?? '');
  const enquiry = { name: line(form.name, 100), email: line(form.email, 200), message: block(form.message, 2000) };
  if (!enquiry.name) faults.push('Enter your name.');
  if (!EMAIL.test(enquiry.email)) faults.push('Enter your email address.');
  if (!site) faults.push('Enter your website, such as example.com.');
  if (faults.length) return faults;
  const all = await listEnquiries(store);
  // Stops a flood from filling the storage, which has a monthly limit on some hosting.
  if (all.length >= MOST || all.filter((e) => Date.now() - Date.parse(e.at) < DAY_MS).length >= PER_DAY) return ['The form is very busy today. Please write an email instead.'];
  await putJson(store, 'enquiries.json', [{ id: randomBytes(8).toString('hex'), at: new Date().toISOString(), ...enquiry, site: site! }, ...all] satisfies Enquiry[]);
  return [];
}

export const removeEnquiry = async (store: Store, id: string) => putJson(store, 'enquiries.json', (await listEnquiries(store)).filter((e) => e.id !== id));
