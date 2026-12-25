import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { getJson, putJson, type Store } from '../store.ts';

interface Owner {
  salt: string;
  hash: string;
  /** Signs login cookies. New with every password, which ends all earlier logins. */
  secret: string;
}

export const MIN_PASSWORD = 12;
const COOKIE = 'login';
const LASTS_MS = 12 * 60 * 60_000;
const FREE_TRIES = 5;

export const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key)));
  });

/** Compares without giving away, through timing, how much was right. */
export function same(a: string, b: string): boolean {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export const seal = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');
export const cookieValue = (cookies: string | null, name: string) => cookies?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

export type Tried = { ok: true } | { ok: false; reason: string };

/** Lets someone try a password. Wrong tries by the same person have to wait longer and longer. */
export async function limitTries(store: Store, who: string, wrongText: string, check: () => Promise<boolean>): Promise<Tried> {
  const key = `logins/${createHash('sha256').update(who).digest('hex').slice(0, 24)}.json`;
  const tries = (await getJson<{ wrong: number; until: number }>(store, key)) ?? { wrong: 0, until: 0 };
  if (Date.now() < tries.until) return { ok: false, reason: `Too many wrong passwords. Try again in ${Math.ceil((tries.until - Date.now()) / 60_000)} minutes.` };
  // Counted before the check, so that many tries at once cannot slip through.
  const wrong = tries.wrong + 1;
  await putJson(store, key, { wrong, until: wrong >= FREE_TRIES ? Date.now() + Math.min(60, 2 ** (wrong - FREE_TRIES)) * 60_000 : 0 });
  if (!(await check())) return { ok: false, reason: wrongText };
  await store.delete(key);
  return { ok: true };
}

export class Auth {
  #store: Store;

  constructor(store: Store) {
    this.#store = store;
  }

  async hasOwner(): Promise<boolean> {
    return (await getJson<Owner>(this.#store, 'owner.json')) !== null;
  }

  async setPassword(password: string): Promise<void> {
    const salt = randomBytes(16).toString('hex');
    const hash = (await derive(password, salt)).toString('hex');
    await putJson(this.#store, 'owner.json', { salt, hash, secret: randomBytes(32).toString('hex') } satisfies Owner);
  }

  async login(password: string, address: string): Promise<Tried> {
    const owner = await getJson<Owner>(this.#store, 'owner.json');
    if (!owner) return { ok: false, reason: 'No password has been set yet.' };
    return limitTries(this.#store, address, 'That password is not right.', async () => timingSafeEqual(await derive(password, owner.salt), Buffer.from(owner.hash, 'hex')));
  }

  async #sign(text: string): Promise<string | null> {
    const owner = await getJson<Owner>(this.#store, 'owner.json');
    return owner && seal(owner.secret, text);
  }

  async cookie(secure: boolean): Promise<string> {
    const until = String(Date.now() + LASTS_MS);
    return `${COOKIE}=${until}.${await this.#sign(`login ${until}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LASTS_MS / 1000}${secure ? '; Secure' : ''}`;
  }

  clearCookie(): string {
    return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  }

  async isLoggedIn(cookies: string | null): Promise<boolean> {
    const [until, mark] = cookieValue(cookies, COOKIE)?.split('.') ?? [];
    if (!until || !mark || !(Number(until) > Date.now())) return false;
    const want = await this.#sign(`login ${until}`);
    return want !== null && same(mark, want);
  }

  /** A pass for one background scan, used where the scan runs as a separate request (Netlify). */
  async jobPass(id: string): Promise<string> {
    return (await this.#sign(`job ${id}`)) ?? '';
  }
}
