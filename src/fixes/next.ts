import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

const PAGE = /^page\.(?:tsx|jsx|ts|js)$/;
const SOURCE = /\.(?:tsx|jsx|ts|js)$/;
export const SKIP = new Set(['node_modules', '.git', '.next', 'out', 'dist', 'build', 'coverage', '.vercel', '.netlify']);

export interface RouteFile {
  /** Relative to the repo, with forward slashes. */
  file: string;
  router: 'app' | 'pages';
  /** True when one file serves many pages, such as [slug]. */
  dynamic: boolean;
}

/** Read-only view of the code of a Next.js site. */
export class NextSite {
  #files: string[];
  readonly read: (file: string) => string;

  constructor(files: string[], read: (file: string) => string) {
    this.#files = files;
    this.read = read;
    let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    try {
      pkg = JSON.parse(this.read('package.json')) as typeof pkg;
    } catch {
      throw new Error('There is no readable package.json at the top of the repository.');
    }
    if (!pkg.dependencies?.next && !pkg.devDependencies?.next) throw new Error('This is not a Next.js site, or Next.js is not at the top of the repository. Version 1 fixes only those.');
  }

  static fromFolder(folder: string): NextSite {
    const root = realpathSync(folder);
    // Links to other places are left out, so nothing outside the clone is ever read or changed.
    const scan = (dir: string): string[] => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
      const file = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) return SKIP.has(e.name) ? [] : scan(file);
      return e.isFile() ? [file] : [];
    });
    return new NextSite(scan(''), (file) => readFileSync(path.join(root, file), 'utf8'));
  }

  has = (file: string) => this.#files.includes(file);
  /** Code that can hold links and images. Tests and settings are left alone. */
  sources = () => this.#files.filter((f) => SOURCE.test(f) && !/\.d\.ts$|\.(?:test|spec|config|stories)\.|(?:^|\/)(?:__tests__|tests?|e2e|cypress)\//.test(f));

  #base(name: 'app' | 'pages'): string | null {
    return [name, `src/${name}`].find((d) => this.#files.some((f) => f.startsWith(`${d}/`))) ?? null;
  }

  /** The file behind an address on the live site. An exact page wins over a [slug] page. */
  route(url: string): RouteFile | null {
    const wanted = decodeURIComponent(new URL(url).pathname).split('/').filter(Boolean);
    const options: RouteFile[] = [];
    const app = this.#base('app');
    if (app) {
      for (const file of this.#files.filter((f) => f.startsWith(`${app}/`) && PAGE.test(path.posix.basename(f)))) {
        const parts = file.slice(app.length + 1).split('/').slice(0, -1);
        if (parts.some((p) => /^[@_]|^\(\.{1,3}\)/.test(p))) continue;
        const match = matches(parts.filter((p) => !/^\(.*\)$/.test(p)), wanted);
        if (match) options.push({ file, router: 'app', dynamic: match === 'dynamic' });
      }
    }
    const pages = this.#base('pages');
    if (pages) {
      for (const file of this.sources().filter((f) => f.startsWith(`${pages}/`))) {
        const parts = file.slice(pages.length + 1).replace(SOURCE, '').split('/');
        if (parts[0] === 'api' || /^_/.test(parts.at(-1)!)) continue;
        if (parts.at(-1) === 'index') parts.pop();
        const match = matches(parts, wanted);
        if (match) options.push({ file, router: 'pages', dynamic: match === 'dynamic' });
      }
    }
    return options.sort((a, b) => Number(a.dynamic) - Number(b.dynamic))[0] ?? null;
  }

  /** Layout files that wrap an app page, nearest first. */
  layouts(page: string): string[] {
    const dirs = page.split('/').slice(0, -1);
    return dirs.map((_, i) => dirs.slice(0, dirs.length - i).join('/')).flatMap((d) => this.#files.filter((f) => f.startsWith(`${d}/layout.`) && SOURCE.test(f)));
  }

  /** A file such as app/robots.ts that makes the given public file by code. */
  generated(name: 'robots' | 'sitemap'): string | null {
    const app = this.#base('app');
    return this.#files.find((f) => app !== null && new RegExp(`^${app}/(?:\\([^/]+\\)/)?${name}\\.(?:ts|js|tsx|jsx)$`).test(f))
      ?? this.#files.find((f) => new RegExp(`(?:^|/)(?:next-${name}\\.config\\.|${name}\\.xml/route\\.|pages/${name}\\.xml)`).test(f)) ?? null;
  }
}

function matches(parts: string[], wanted: string[]): 'exact' | 'dynamic' | null {
  let dynamic = false;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (/^\[\[\.\.\..+\]\]$/.test(p)) return 'dynamic';
    if (/^\[\.\.\..+\]$/.test(p)) return wanted.length > i ? 'dynamic' : null;
    if (/^\[.+\]$/.test(p) && wanted[i] !== undefined) dynamic = true;
    else if (p !== wanted[i]) return null;
  }
  return parts.length === wanted.length ? (dynamic ? 'dynamic' : 'exact') : null;
}
