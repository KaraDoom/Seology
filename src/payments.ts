import { randomBytes } from 'node:crypto';
import { importsPrefix } from './client.ts';
import { getJson, putJson, type Store } from './store.ts';

/** Something a client is asked to pay. Test mode only: no real money moves. */
export interface Payment {
  id: string;
  text: string;
  /** In the smallest unit, such as pence. */
  amount: number;
  currency: Currency;
  createdAt: string;
  paidAt: string | null;
  /** The Stripe page where it was last tried. */
  session: string | null;
  /** This report is opened in full once it is paid. */
  report: string | null;
}

/** All of these have a hundred small units. */
export const CURRENCIES = ['USD', 'GBP', 'EUR', 'INR'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const money = (p: Pick<Payment, 'amount' | 'currency'>) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency }).format(p.amount / 100);

const API = 'https://api.stripe.com/v1/checkout/sessions';
const VERSION = '2026-12-16.endive';
const key = (id: string) => importsPrefix(id).replace(/imports\/$/, 'payments.json');

export const listPayments = async (store: Store, id: string) => (await getJson<Payment[]>(store, key(id))) ?? [];
const save = (store: Store, id: string, all: Payment[]) => putJson(store, key(id), all);

/** Why payments cannot be taken now. null when they can. */
export function paymentsOff(): string | null {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return 'No Stripe key is set.';
  // Real money needs prices, tax, refunds and terms that are settled first.
  return /^(?:sk|rk)_test_/.test(secret) ? null : 'This is not a Stripe test key. Payments work in test mode only, so it is not used.';
}

/** Reads "49", "49.50" and "1,200.00" without rounding. null when it is not an amount between 1 and 100,000. */
export function readAmount(text: string): number | null {
  const match = /^(\d{1,3}(?:,\d{3})+|\d{1,6})(?:\.(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const amount = Number(match[1]!.replaceAll(',', '')) * 100 + Number(match[2] ?? 0);
  return amount >= 100 && amount <= 10_000_000 ? amount : null;
}

export async function addPayment(store: Store, id: string, p: Pick<Payment, 'text' | 'amount' | 'currency' | 'report'>): Promise<void> {
  await save(store, id, [{ ...p, id: randomBytes(8).toString('hex'), createdAt: new Date().toISOString(), paidAt: null, session: null }, ...(await listPayments(store, id))]);
}

export async function removePayment(store: Store, id: string, payment: string): Promise<void> {
  // A paid one is kept as a record.
  await save(store, id, (await listPayments(store, id)).filter((p) => p.id !== payment || p.paidAt));
}

interface Session {
  id: string;
  url: string | null;
  status: 'open' | 'complete' | 'expired';
  payment_status: string;
  amount_total: number;
  currency: string;
  livemode: boolean;
  metadata: Record<string, string>;
}

async function ask(outside: typeof fetch, path: string, body?: URLSearchParams): Promise<Session> {
  const off = paymentsOff();
  if (off) throw new Error(off);
  const res = await outside(API + path, {
    method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'stripe-version': VERSION }, ...(body && { body }), signal: AbortSignal.timeout(20_000),
  });
  const answer = (await res.json().catch(() => null)) as (Session & { error?: { message?: string } }) | null;
  if (!res.ok || !answer) throw new Error(`Stripe answered HTTP ${res.status}${answer?.error?.message ? `: ${answer.error.message.slice(0, 200)}` : ''}.`);
  return answer;
}

const settled = (s: Session, p: Payment) => s.payment_status === 'paid' && s.metadata.payment === p.id && s.amount_total === p.amount && s.currency.toUpperCase() === p.currency && !s.livemode;

/** Asks Stripe whether a payment went through. What the browser says is never believed. Returns the payment as it now stands. */
export async function checkPayment(store: Store, id: string, payment: string, outside: typeof fetch): Promise<Payment | null> {
  const found = (await listPayments(store, id)).find((p) => p.id === payment);
  if (!found?.session || found.paidAt) return found ?? null;
  if (!settled(await ask(outside, `/${encodeURIComponent(found.session)}`), found)) return found;
  const paid = { ...found, paidAt: new Date().toISOString() };
  await save(store, id, (await listPayments(store, id)).map((p) => (p.id === payment ? paid : p)));
  return paid;
}

/** Returns the address of Stripe's payment page, or null when it turns out to be paid already. */
export async function startPayment(store: Store, id: string, payment: string, back: string, outside: typeof fetch): Promise<string | null> {
  const found = await checkPayment(store, id, payment, outside);
  if (!found) throw new Error('This payment is no longer asked for.');
  if (found.paidAt) return null;
  if (found.session) {
    // Going back to the same page keeps anyone from paying twice.
    const old = await ask(outside, `/${encodeURIComponent(found.session)}`);
    if (old.status === 'open' && old.url) return old.url;
    if (old.status === 'complete') throw new Error('Stripe is still working on this payment. Look again in a few minutes.');
  }
  const session = await ask(outside, '', new URLSearchParams({
    mode: 'payment', success_url: `${back}?paid=${found.id}`, cancel_url: back, client_reference_id: found.id, 'metadata[payment]': found.id,
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': found.currency.toLowerCase(), 'line_items[0][price_data][unit_amount]': String(found.amount), 'line_items[0][price_data][product_data][name]': found.text,
  }));
  if (!session.url?.startsWith('https://checkout.stripe.com/')) throw new Error('Stripe gave no payment page.');
  await save(store, id, (await listPayments(store, id)).map((p) => (p.id === payment ? { ...p, session: session.id } : p)));
  return session.url;
}
