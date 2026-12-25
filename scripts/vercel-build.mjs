// Packs the web app into the folder layout that Vercel deploys: https://vercel.com/docs/build-output-api
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const out = '.vercel/output';
const app = `${out}/functions/app.func`;
const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2));

await rm(out, { recursive: true, force: true });
await mkdir(app, { recursive: true });
await mkdir(`${out}/static`);
await build({
  entryPoints: ['src/web/vercel.ts'],
  outfile: `${app}/index.mjs`,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  // Some packages still use "require", which this kind of file does not have by itself.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
await json(`${app}/.vc-config.json`, { runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 300 });
await json(`${out}/config.json`, {
  version: 3,
  routes: [{ handle: 'filesystem' }, { src: '/.*', dest: '/app' }],
  // Once a day is the most that the free plan allows.
  crons: [{ path: '/cron', schedule: '0 5 * * *' }],
});
