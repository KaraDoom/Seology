import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createTwoFilesPatch } from 'diff';
import { importsPrefix, parseRepo } from '../client.ts';
import { APP_NAME } from '../config.ts';
import type { ScanFile } from '../output.ts';
import type { Store } from '../store.ts';
import { BRANCH_PREFIX, fixName, openPullRequest, type Fix, type GitHubOptions, type Workspace } from './engine.ts';
import { NextSite, SKIP } from './next.ts';
import { propose, type Proposal } from './proposals.ts';
import { readTar } from './tar.ts';

const API = 'https://api.github.com';
/** A larger repository needs a PC or VPS, where Git can handle it. */
const MAX_PACKED = 100_000_000;
const MAX_UNPACKED = 400_000_000;
const MAX_FILE = 1_000_000;
/** The only files a fix reads or changes. */
const NEEDED = /^package\.json$|^public\/(?:robots\.txt|sitemap\.xml)$|\.(?:tsx|jsx|ts|js)$/;

const NOT_BUILT = 'Not run on this copy, because this kind of hosting cannot build a site. Checks that the repository or its hosting has set up will run on the pull request. Read their result before you merge.';

interface Snapshot {
  base: string;
  commit: string;
  names: string[];
  links: string[];
  text: Record<string, string>;
}

/** Works through GitHub alone, for hosting without Git or room to build a site. */
export class HostedRepo implements Workspace {
  #store: Store;
  #key: string;
  #at: string;
  #web: string;
  #options: GitHubOptions;
  #snapshot: Promise<Snapshot | null> | null = null;

  constructor(store: Store, id: string, repoUrl: string, options: GitHubOptions = {}) {
    const repo = parseRepo(repoUrl);
    if (!repo) throw new Error('Add the client’s GitHub repository under Details first.');
    this.#store = store;
    this.#options = options;
    this.#at = `/repos/${repo.owner}/${repo.name}`;
    this.#web = `https://github.com/${repo.owner}/${repo.name}`;
    // The address is part of the name, so changing the repository starts with a new copy.
    this.#key = importsPrefix(id).replace(/imports\/$/, `code/${createHash('sha256').update(repoUrl).digest('hex').slice(0, 8)}.gz`);
  }

  async #ask(path: string, body?: unknown): Promise<Response> {
    const token = process.env.GITHUB_TOKEN;
    const res = await (this.#options.fetch ?? fetch)(`${API}${this.#at}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { accept: 'application/vnd.github+json', 'user-agent': APP_NAME, ...(token && { authorization: `Bearer ${token}` }), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return res;
    const why = ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? '';
    const hint = res.status === 404 || res.status === 401 || res.status === 403
      ? token ? ' Check that GITHUB_TOKEN may read and write this repository (Contents and Pull requests).' : ' A private repository needs GITHUB_TOKEN in the hosting settings.' : '';
    throw new Error(`GitHub answered HTTP ${res.status}${why && ` (${why.slice(0, 200)})`}.${hint}`);
  }

  #json = async <T>(path: string, body?: unknown) => (await (await this.#ask(path, body)).json()) as T;

  #load(): Promise<Snapshot | null> {
    return (this.#snapshot ??= this.#store.get(this.#key).then((raw) => raw && (JSON.parse(gunzipSync(raw).toString('utf8')) as Snapshot)));
  }

  async #code(): Promise<Snapshot> {
    const found = await this.#load();
    if (!found) throw new Error('Get the code first.');
    return found;
  }

  exists = async () => (await this.#load()) !== null;

  async refresh(): Promise<string> {
    const { default_branch: base } = await this.#json<{ default_branch: string }>('');
    const { sha: commit } = await this.#json<{ sha: string }>(`/commits/${encodeURIComponent(base)}`);
    const res = await this.#ask(`/tarball/${commit}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of res.body ?? []) {
      size += part.length;
      if (size > MAX_PACKED) throw new Error('This repository is too large for this copy. Use your PC or a VPS for its fixes.');
      parts.push(part);
    }
    const snapshot: Snapshot = { base, commit, names: [], links: [], text: {} };
    for (const entry of readTar(gunzipSync(Buffer.concat(parts), { maxOutputLength: MAX_UNPACKED }))) {
      // GitHub puts everything in one folder named after the commit.
      const name = entry.name.split('/').slice(1).join('/');
      if (!name || name.split('/').some((p) => SKIP.has(p))) continue;
      if (entry.kind === 'link') snapshot.links.push(name);
      if (entry.kind !== 'file') continue;
      snapshot.names.push(name);
      if (!NEEDED.test(name) || entry.body.length > MAX_FILE) continue;
      const text = entry.body.toString('utf8');
      // Other encodings would be damaged by a change, so those files are left out.
      if (Buffer.from(text).equals(entry.body)) snapshot.text[name] = text;
    }
    await this.#store.put(this.#key, gzipSync(JSON.stringify(snapshot)));
    this.#snapshot = Promise.resolve(snapshot);
    return base;
  }

  proposals = async (scan: ScanFile) => propose(await this.#site(), scan);

  async #site(): Promise<NextSite> {
    const { names, text } = await this.#code();
    // A file that was left out counts as not there.
    return new NextSite(names.filter((n) => !NEEDED.test(n) || n in text), (file) => {
      const found = text[file];
      if (found === undefined) throw new Error(`${file} was not read.`);
      return found;
    });
  }

  async make(proposal: Proposal, answers: Record<string, string>, log: (line: string) => void): Promise<Fix> {
    if (proposal.blocked) throw new Error(proposal.blocked);
    const { base, commit, links, text } = await this.#code();
    const changes = [...proposal.make(answers)].filter(([file, next]) => text[file] !== next);
    if (!changes.length) throw new Error('This fix changes nothing. The repository may already have it: get the latest code and scan the live site again.');
    for (const [file] of changes) {
      if (links.some((l) => file === l || file.startsWith(`${l}/`))) throw new Error(`${file} is reached through a link, so it was not changed.`);
    }
    const diff = changes.map(([file, next]) => createTwoFilesPatch(file in text ? `a/${file}` : '/dev/null', `b/${file}`, text[file] ?? '', next)).join('\n');
    log(`Changed ${changes.map(([file]) => file).join(', ')}`);
    const name = fixName(proposal);
    return {
      name, key: proposal.key, check: proposal.check, title: proposal.title, page: proposal.page, branch: BRANCH_PREFIX + name, base, commit,
      files: changes.map(([file]) => file), diff, changes: Object.fromEntries(changes),
      checks: ['Build', 'Tests'].map((n) => ({ name: n, result: 'skipped' as const, output: NOT_BUILT })), createdAt: new Date().toISOString(), pullRequest: null,
    };
  }

  /** Makes the approved branch on GitHub, holding exactly the change that was shown, and opens a pull request. */
  async send(fix: Fix, finding: string): Promise<NonNullable<Fix['pullRequest']>> {
    if (!fix.branch.startsWith(BRANCH_PREFIX) || fix.branch === fix.base) throw new Error('Only a fix branch can be sent.');
    if (!fix.changes) throw new Error('This fix was made on another copy. Make it again here.');
    if (!process.env.GITHUB_TOKEN) throw new Error('Set GITHUB_TOKEN in the hosting settings first, then redeploy. It needs Contents and Pull requests set to read and write, for client repositories only.');
    const { tree: old } = await this.#json<{ tree: { sha: string } }>(`/git/commits/${fix.commit}`);
    const tree = await this.#json<{ sha: string }>('/git/trees', { base_tree: old.sha, tree: Object.entries(fix.changes).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) });
    const commit = await this.#json<{ sha: string }>('/git/commits', { message: `SEO: ${fix.title}`, tree: tree.sha, parents: [fix.commit] });
    await this.#json('/git/refs', { ref: `refs/heads/${fix.branch}`, sha: commit.sha });
    return openPullRequest(fix, finding, this.#at, this.#web, this.#options.fetch);
  }

  /** Nothing was sent, so there is nothing to take back. */
  drop = async () => {};
}
