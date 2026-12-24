import type { Store } from '../src/store.ts';

/** Keeps everything in memory. Also stands in for Netlify Blobs. */
export class MemoryStore implements Store {
  files = new Map<string, Buffer>();
  get = async (key: string) => this.files.get(key) ?? null;
  put = async (key: string, value: string | Buffer) => void this.files.set(key, Buffer.from(value));
  list = async (prefix: string) => [...this.files.keys()].filter((k) => k.startsWith(prefix)).sort();
  delete = async (key: string) => void this.files.delete(key);
}
