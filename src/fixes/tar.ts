export interface TarEntry {
  name: string;
  kind: 'file' | 'link' | 'other';
  body: Buffer;
}

/** Reads the files in an unpacked .tar archive. */
export function* readTar(tar: Buffer): Generator<TarEntry> {
  const text = (from: number, length: number) => tar.toString('utf8', from, from + length).replace(/\0.*$/s, '');
  let longName: string | null = null;
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0;) {
    const size = parseInt(text(at + 124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0 || at + 512 + size > tar.length) throw new Error('The code from GitHub arrived damaged. Try again.');
    const type = String.fromCharCode(tar[at + 156]!);
    const folder = text(at + 345, 155);
    const name: string = longName ?? (folder ? `${folder}/` : '') + text(at, 100);
    const body = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    // "x" holds more about the next file, such as a name too long for its own place.
    if (type === 'x') {
      longName = paxPath(body);
      continue;
    }
    if (type === 'g') continue;
    longName = null;
    yield { name, kind: type === '0' || type === '\0' ? 'file' : type === '2' || type === '1' ? 'link' : 'other', body };
  }
}

/** Records look like "27 path=some/long/name\n", where the number is the length of the whole record. */
function paxPath(body: Buffer): string | null {
  for (let at = 0; at < body.length;) {
    const space = body.indexOf(32, at);
    const length = Number(body.toString('utf8', at, space));
    if (space < 0 || !(length > 0)) return null;
    const record = body.toString('utf8', space + 1, at + length - 1);
    if (record.startsWith('path=')) return record.slice(5);
    at += length;
  }
  return null;
}
