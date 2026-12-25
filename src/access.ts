import { randomBytes, randomInt } from 'node:crypto';
import { importsPrefix, isClientId } from './client.ts';
import { getJson, putJson, type Store } from './store.ts';
import { cookieValue, derive, limitTries, same, seal, type Tried } from './web/auth.ts';

/** Lets one client log in to see the reports you share. */
export interface Access {
  salt: string;
  hash: string;
  /** Signs this client's cookies. New with every password, which ends all earlier logins. */
  secret: string;
  createdAt: string;
}

const COOKIE = 'client';
const LASTS_MS = 7 * 24 * 60 * 60_000;
/** Without letters and digits that look alike. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

const key = (id: string) => importsPrefix(id).replace(/imports\/$/, 'access.json');
export const loadAccess = (store: Store, id: string) => getJson<Access>(store, key(id));
export const removeAccess = (store: Store, id: string) => store.delete(key(id));

/** Makes a new password and returns it. Only its hash is kept, so it can be shown just this once. */
export async function grantAccess(store: Store, id: string): Promise<string> {
  const password = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
  const salt = randomBytes(16).toString('hex');
  await putJson(store, key(id), { salt, hash: (await derive(password, salt)).toString('hex'), secret: randomBytes(32).toString('hex'), createdAt: new Date().toISOString() } satisfies Access);
  return password;
}

export function clientLogin(store: Store, id: string | null, password: string, address: string): Promise<Tried> {
  return limitTries(store, `client ${address}`, 'That website and password do not belong together.', async () => {
    const access = id && isClientId(id) ? await loadAccess(store, id) : null;
    // The same work is done for an unknown website, so the time taken does not tell who is a client.
    const given = (await derive(password.trim().toLowerCase(), access?.salt ?? 'none')).toString('hex');
    return access !== null && same(given, access.hash);
  });
}

export async function clientCookie(store: Store, id: string, secure: boolean): Promise<string> {
  const access = await loadAccess(store, id);
  const until = Date.now() + LASTS_MS;
  return `${COOKIE}=${id}.${until}.${seal(access!.secret, `client ${id} ${until}`)}; Path=/client; HttpOnly; SameSite=Lax; Max-Age=${LASTS_MS / 1000}${secure ? '; Secure' : ''}`;
}

export const clearClientCookie = () => `${COOKIE}=; Path=/client; HttpOnly; SameSite=Lax; Max-Age=0`;

/** The client who is logged in, or null. */
export async function whichClient(store: Store, cookies: string | null): Promise<string | null> {
  const [id, until, mark] = cookieValue(cookies, COOKIE)?.split('.') ?? [];
  if (!id || !until || !mark || !isClientId(id) || !(Number(until) > Date.now())) return null;
  const access = await loadAccess(store, id);
  return access && same(mark, seal(access.secret, `client ${id} ${until}`)) ? id : null;
}
