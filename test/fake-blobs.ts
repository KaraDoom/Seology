/** Stands in for Vercel Blob by answering its web requests. Everything else goes out as usual. */
export function fakeBlobs() {
  const files = new Map<string, Buffer>();
  const count = { reads: 0, writes: 0, lists: 0 };
  const real = globalThis.fetch;
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
  const about = (pathname: string) => ({ url: `https://test.private.blob.vercel-storage.com/${pathname}`, downloadUrl: '', pathname, size: 1, uploadedAt: new Date().toISOString(), etag: 'x', contentType: 'x', contentDisposition: 'x' });

  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);
    if (url.hostname === 'test.private.blob.vercel-storage.com') {
      count.reads++;
      if (url.searchParams.get('cache') !== '0') throw new Error('Read through the cache.');
      const file = files.get(decodeURIComponent(url.pathname.slice(1)));
      return file ? new Response(new Uint8Array(file)) : new Response('', { status: 404 });
    }
    if (url.hostname !== 'vercel.com' && url.hostname !== 'blob.vercel-storage.com') return real(input, init);
    if (init?.method === 'PUT') {
      count.writes++;
      const pathname = url.searchParams.get('pathname')!;
      if (headers.get('x-vercel-blob-access') !== 'private') return json({ error: { code: 'bad_request', message: 'not private' } }, 400);
      if (files.has(pathname) && headers.get('x-allow-overwrite') !== '1') return json({ error: { code: 'bad_request', message: 'exists' } }, 400);
      files.set(pathname, Buffer.from(await new Response(init.body).arrayBuffer()));
      return json(about(pathname));
    }
    if (url.pathname.endsWith('/delete')) {
      for (const name of (JSON.parse(String(init?.body)) as { urls: string[] }).urls) files.delete(name);
      return json(null);
    }
    count.lists++;
    // Two names at a time, so that reading on after the first part is tested too.
    const all = [...files.keys()].filter((k) => k.startsWith(url.searchParams.get('prefix') ?? '')).sort();
    const from = Number(url.searchParams.get('cursor') ?? 0);
    return json({ blobs: all.slice(from, from + 2).map(about), hasMore: all.length > from + 2, cursor: String(from + 2) });
  };
  return { files, count, restore: () => void (globalThis.fetch = real) };
}
