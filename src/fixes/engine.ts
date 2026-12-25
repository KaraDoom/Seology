import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { devNull } from 'node:os';
import path from 'node:path';
import { APP_NAME } from '../config.ts';
import { importsPrefix, parseRepo } from '../client.ts';
import type { ScanFile } from '../output.ts';
import { getJson, putJson, type Store } from '../store.ts';
import { NextSite } from './next.ts';
import { propose, type Proposal } from './proposals.ts';
import { cleanEnv, run, type RunResult } from './run.ts';

const GIT_MS = 5 * 60_000;
const BUILD_MS = 15 * 60_000;
export const BRANCH_PREFIX = 'seology/';

export interface Check {
  name: string;
  result: 'passed' | 'failed' | 'skipped';
  output: string;
}

/** One fix on its own branch. Nothing leaves this computer before approval. */
export interface Fix {
  /** Set where approval changes the live website itself. */
  live?: true;
  name: string;
  key: string;
  check: string;
  title: string;
  page: string;
  branch: string;
  base: string;
  /** The exact commit that was shown. Only this one can be sent. */
  commit: string;
  files: string[];
  diff: string;
  /** The new file contents, kept where there is no clone to hold the commit. */
  changes?: Record<string, string>;
  /** What stood there before, to notice other changes and to undo this one. */
  before?: Record<string, string>;
  undoneAt?: string;
  checks: Check[];
  createdAt: string;
  /** Set once approved and sent to GitHub. */
  pullRequest: { url: string; opened: boolean; at: string } | null;
}

const fixesPrefix = (id: string) => importsPrefix(id).replace(/imports\/$/, 'fixes/');
export const isFixName = (name: string) => /^[a-z0-9-]{1,80}$/.test(name);
export const loadFix = (store: Store, id: string, name: string) => getJson<Fix>(store, `${fixesPrefix(id)}${name}.json`);
export const saveFix = (store: Store, id: string, fix: Fix) => putJson(store, `${fixesPrefix(id)}${fix.name}.json`, fix);

export async function listFixes(store: Store, id: string): Promise<Fix[]> {
  const all = await Promise.all((await store.list(fixesPrefix(id))).map((k) => getJson<Fix>(store, k)));
  return all.filter((f) => f !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface GitHubOptions {
  /** Where to clone from. Replaced in tests. */
  remote?: (repoUrl: string) => string;
  fetch?: typeof fetch;
}

/** The code of one client's site, as a local clone or as a copy read from GitHub. */
export interface Workspace {
  exists(): Promise<boolean>;
  /** Gets the latest code and returns the name of the main branch. */
  refresh(): Promise<string>;
  /** What can be fixed, from the latest scan. */
  proposals(scan: ScanFile): Promise<Proposal[]>;
  make(proposal: Proposal, answers: Record<string, string>, log: (line: string) => void): Promise<Fix>;
  send(fix: Fix, finding: string): Promise<NonNullable<Fix['pullRequest']>>;
  drop(fix: Fix): Promise<void>;
  /** Puts back what an approved fix changed. Only where fixes go straight to the website. */
  undo?(fix: Fix): Promise<void>;
}

export const fixName = (proposal: Proposal) =>
  `${proposal.check.replaceAll('_', '-')}-${createHash('sha256').update(proposal.key).digest('hex').slice(0, 6)}-${Date.now().toString(36)}`;

/** Opens a pull request for a branch that is on GitHub. Without a token, or when GitHub refuses, gives the link to open it by hand. */
export async function openPullRequest(fix: Fix, finding: string, repo: string, web: string, ask: typeof fetch = fetch): Promise<NonNullable<Fix['pullRequest']>> {
  const at = new Date().toISOString();
  const compare = { url: `${web}/compare/${encodeURIComponent(fix.base)}...${encodeURIComponent(fix.branch)}?expand=1`, opened: false, at };
  const token = process.env.GITHUB_TOKEN;
  if (!token) return compare;
  const checks = fix.checks.map((c) => `- ${c.name}: ${c.result === 'skipped' ? 'not run' : c.result}`).join('\n');
  const res = await ask(`https://api.github.com${repo}/pulls`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': APP_NAME },
    body: JSON.stringify({ title: `SEO: ${fix.title}`, head: fix.branch, base: fix.base, body: `${finding}\n\nChecks on the branch:\n${checks}\n\nPlease review before merging.` }),
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  const answer = (await res?.json().catch(() => null)) as { html_url?: string } | null;
  return res?.ok && answer?.html_url?.startsWith(`${web}/pull/`) ? { url: answer.html_url, opened: true, at } : compare;
}

/** The local clone, on a PC or VPS. */
export class Clone implements Workspace {
  readonly dir: string;
  #repo: { owner: string; name: string };
  #remote: string;
  #options: GitHubOptions;

  constructor(workDir: string, id: string, repoUrl: string, options: GitHubOptions = {}) {
    const repo = parseRepo(repoUrl);
    if (!repo) throw new Error('Add the client’s GitHub repository under Details first.');
    this.#repo = repo;
    this.#options = options;
    this.#remote = options.remote?.(repoUrl) ?? `${repoUrl}.git`;
    // The address is part of the name, so changing the repository starts with a new clone.
    this.dir = path.join(workDir, id, `${repo.name}-${createHash('sha256').update(this.#remote).digest('hex').slice(0, 8)}`);
  }

  exists = async () => existsSync(path.join(this.dir, '.git'));

  async #git(args: string[], cwd = this.dir): Promise<string> {
    const token = process.env.GITHUB_TOKEN;
    // The token goes in through the environment, so it is not saved in the clone or shown in the list of running programs.
    const auth: Record<string, string> = token
      ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` }
      : {};
    const result = await run('git', ['-c', `core.hooksPath=${devNull}`, '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd, timeoutMs: GIT_MS, env: cleanEnv({ GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...auth }) });
    if (!result.ok) throw new Error(`Git could not finish (${args[0]}): ${result.output.slice(-600)}`);
    return result.output;
  }

  /** Gets the code, or the latest version of it, and returns the name of the main branch. */
  async refresh(): Promise<string> {
    if (await this.exists()) await this.#git(['fetch', '--prune', 'origin']);
    else {
      await mkdir(path.dirname(this.dir), { recursive: true });
      await this.#git(['clone', '--no-recurse-submodules', this.#remote, this.dir], path.dirname(this.dir));
    }
    await this.#git(['remote', 'set-head', 'origin', '--auto']);
    const base = await this.base();
    await this.reset(base);
    return base;
  }

  base = async () => (await this.#git(['rev-parse', '--abbrev-ref', 'origin/HEAD'])).replace(/^origin\//, '');

  /** Puts the folder back to the main branch as it is on GitHub. */
  async reset(base: string): Promise<void> {
    await this.#git(['checkout', '--force', '--detach', `origin/${base}`]);
    await this.#git(['clean', '-fd']);
  }

  proposals = async (scan: ScanFile) => propose(NextSite.fromFolder(this.dir), scan);

  async #write(file: string, text: string): Promise<void> {
    const parts = file.split('/');
    // A link in the repository could point anywhere on this computer, so none is ever written through.
    for (let i = 1; i <= parts.length; i++) {
      const stat = await lstat(path.join(this.dir, ...parts.slice(0, i))).catch(() => null);
      if (stat?.isSymbolicLink()) throw new Error(`${file} is reached through a link, so it was not changed.`);
    }
    const target = path.join(this.dir, ...parts);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text);
  }

  /** Makes one fix on its own branch, then builds and tests the site with it. */
  async make(proposal: Proposal, answers: Record<string, string>, log: (line: string) => void): Promise<Fix> {
    if (proposal.blocked) throw new Error(proposal.blocked);
    const base = await this.base();
    const name = fixName(proposal);
    const branch = BRANCH_PREFIX + name;
    const changes = proposal.make(answers);
    try {
      await this.#git(['checkout', '-B', branch, `origin/${base}`]);
      for (const [file, text] of changes) await this.#write(file, text);
      const files = [...changes.keys()];
      await this.#git(['add', '--force', '--', ...files]);
      if (!(await this.#git(['diff', '--cached', '--name-only']))) throw new Error('This fix changes nothing. The repository may already have it: get the latest code and scan the live site again.');
      await this.#git(['-c', `user.name=${APP_NAME}`, '-c', 'user.email=seology@localhost', 'commit', '--no-verify', '-m', `SEO: ${proposal.title}`]);
      const commit = await this.#git(['rev-parse', 'HEAD']);
      const diff = await this.#git(['diff', '--no-color', '--no-ext-diff', `origin/${base}`, commit]);
      log(`Changed ${files.join(', ')}`);

      const checks = await this.#check(log);
      if (checks.some((c) => c.result === 'failed')) {
        log('Something failed. Trying the same on the unchanged site, to see whether the fix is to blame');
        await this.reset(base);
        const before = await this.#check(log);
        for (const c of checks) {
          const old = before.find((b) => b.name === c.name);
          if (c.result === 'failed' && old?.result === 'failed') c.output = `This also fails without the fix, so the fix is not the likely reason.\n\n${c.output}`;
        }
      }
      return { name, key: proposal.key, check: proposal.check, title: proposal.title, page: proposal.page, branch, base, commit, files, diff, checks, createdAt: new Date().toISOString(), pullRequest: null };
    } finally {
      await this.reset(base);
    }
  }

  async #check(log: (line: string) => void): Promise<Check[]> {
    const pkg = JSON.parse(await readFile(path.join(this.dir, 'package.json'), 'utf8')) as { scripts?: Record<string, string>; packageManager?: string };
    const has = (file: string) => existsSync(path.join(this.dir, file));
    const manager = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : 'npm';
    const env = cleanEnv({ CI: 'true', NEXT_TELEMETRY_DISABLED: '1' });
    const out: Check[] = [];
    const step = async (name: string, args: string[]): Promise<RunResult> => {
      log(`${name}: ${manager} ${args.join(' ')}`);
      const result = await run(manager, args, { cwd: this.dir, env, timeoutMs: BUILD_MS });
      out.push({ name, result: result.ok ? 'passed' : 'failed', output: result.output });
      log(`${name} ${result.ok ? 'passed' : 'failed'}`);
      return result;
    };
    const skip = (name: string, output: string) => out.push({ name, result: 'skipped', output });

    const install = manager === 'npm' ? [has('package-lock.json') ? 'ci' : 'install', '--no-audit', '--no-fund'] : ['install', '--frozen-lockfile'];
    if (!(await step('Install', install)).ok) {
      skip('Build', 'Not run, because the packages could not be installed.');
      skip('Tests', 'Not run, because the packages could not be installed.');
      return out;
    }
    if (pkg.scripts?.build) await step('Build', ['run', 'build']);
    else skip('Build', 'The site has no build script.');
    if (pkg.scripts?.test && !/no test specified/.test(pkg.scripts.test)) await step('Tests', ['run', 'test']);
    else skip('Tests', 'The site has no tests.');
    return out;
  }

  /** Sends the approved branch to GitHub and opens a pull request. Never touches the main branch. */
  async send(fix: Fix, finding: string): Promise<NonNullable<Fix['pullRequest']>> {
    if (!fix.branch.startsWith(BRANCH_PREFIX) || fix.branch === fix.base) throw new Error('Only a fix branch can be sent.');
    if ((await this.#git(['rev-parse', `refs/heads/${fix.branch}`])) !== fix.commit) throw new Error('The branch changed after you saw it. Make the fix again.');
    await this.#git(['push', 'origin', `${fix.commit}:refs/heads/${fix.branch}`]);
    const { owner, name } = this.#repo;
    return openPullRequest(fix, finding, `/repos/${owner}/${name}`, `https://github.com/${owner}/${name}`, this.#options.fetch);
  }

  async drop(fix: Fix): Promise<void> {
    if ((await this.exists()) && fix.branch.startsWith(BRANCH_PREFIX)) await this.#git(['branch', '-D', fix.branch]).catch(() => {});
  }
}

export function readAnswers(proposal: Proposal, form: Record<string, string>): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const field of proposal.fields) {
    const value = (form[field.name] ?? '').replace(/\s+/g, ' ').trim();
    if (value.length > 500) throw new Error(`“${field.label}” is too long.`);
    if (!value && field.required) throw new Error(`Fill in “${field.label}”. ${APP_NAME} never makes up facts.`);
    answers[field.name] = value;
  }
  return answers;
}

export const deleteFix = (store: Store, id: string, name: string) => store.delete(`${fixesPrefix(id)}${name}.json`);
export const deleteClones = (workDir: string, id: string) => rm(path.join(workDir, id), { recursive: true, force: true });
