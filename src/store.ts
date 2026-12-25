import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Where client data lives: a folder on a PC or VPS, or the hosting's own storage. Keys look like "clients/x/client.json". */
export interface Store {
  get(key: string): Promise<Buffer | null>;
  put(key: string, value: string | Buffer): Promise<void>;
  /** All keys that start with the prefix, sorted. */
  list(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
  /** Set where every read and write counts towards a monthly limit, so progress is saved and asked for less often. */
  readonly metered?: boolean;
}

export async function getJson<T>(store: Store, key: string): Promise<T | null> {
  const raw = await store.get(key);
  return raw && (JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, '')) as T);
}

export const putJson = (store: Store, key: string, value: unknown) => store.put(key, `${JSON.stringify(value, null, 2)}\n`);

export class FileStore implements Store {
  #root: string;

  constructor(root: string) {
    this.#root = path.resolve(root);
  }

  /** Turns a key into a path, and refuses one that would leave the data folder. */
  #path(key: string): string {
    const file = path.resolve(this.#root, key);
    if (!file.startsWith(this.#root + path.sep)) throw new Error('That name is not allowed.');
    return file;
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.#path(key));
    } catch (err) {
      if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '')) return null;
      throw err;
    }
  }

  async put(key: string, value: string | Buffer): Promise<void> {
    const file = this.#path(key);
    await mkdir(path.dirname(file), { recursive: true });
    // Written beside the old file and swapped in, so a crash cannot leave half a file.
    const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(temp, value, { mode: 0o600 });
    await rename(temp, file);
  }

  async list(prefix: string): Promise<string[]> {
    const dir = prefix.slice(0, prefix.lastIndexOf('/') + 1);
    const names = await readdir(this.#path(dir || '.keep').replace(/\.keep$/, ''), { recursive: true, withFileTypes: true }).catch(() => []);
    return names
      .filter((n) => n.isFile() && !n.name.endsWith('.tmp'))
      .map((n) => path.relative(this.#root, path.join(n.parentPath, n.name)).split(path.sep).join('/'))
      .filter((k) => k.startsWith(prefix))
      .sort();
  }

  async delete(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }
}
