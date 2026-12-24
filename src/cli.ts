import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { clientName, listClients, loadClient, parseRanking, parseSite, saveClient } from './client.ts';
import { APP_NAME, dataDir, LIMITS, PROJECT_DIR } from './config.ts';
import { save, summary } from './output.ts';
import { scan } from './scan.ts';
import type { ClientInput } from './types.ts';

const HELP = `${APP_NAME}: finds likely reasons why a site is not ranking on Google.

  npm run new               add a client by answering a few questions
  npm run scan <client>     scan that client's site, for example: npm run scan example-com
`;

async function newClient(): Promise<void> {
  const root = dataDir();
  const rl = createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (question: string): Promise<string> => {
    process.stdout.write(`${question}\n> `);
    const { value, done } = await lines.next();
    if (done) throw new Error('The questions were not finished, so nothing was saved.');
    return String(value).trim();
  };
  const need = async <T>(question: string, read: (text: string) => T | null, hint: string): Promise<T> => {
    for (;;) {
      const value = read(await ask(question));
      if (value !== null) return value;
      console.log(hint);
    }
  };
  const many = async <T>(question: string, read: (text: string) => T | null, hint: string, max = 20): Promise<T[]> => {
    console.log(`${question} One per line. Leave empty when done.`);
    const out: T[] = [];
    while (out.length < max) {
      const text = await ask(`${out.length + 1}.`);
      if (!text) break;
      const value = read(text);
      if (value === null) console.log(hint);
      else out.push(value);
    }
    return out;
  };
  const text = (t: string) => t || null;

  try {
    const siteUrl = await need('Client website, for example example.com', parseSite, 'That is not a web address.');
    const allowed = await need('Has the client given you permission to scan it? (yes/no)', (t) => (/^y(?:es)?$/i.test(t) ? true : /^no?$/i.test(t) ? false : null), 'Please type yes or no.');
    if (!allowed) {
      console.log('Ask for permission first. Nothing was saved.');
      return;
    }
    const businessType = await need('Type of business, for example plumber', text, 'Please type something.');
    const city = await need('City', text, 'Please type something.');
    const targetSearches = await many('Searches the client wants to appear for.', text, '');
    const competitors = await many(`Competitor websites, up to ${LIMITS.competitors}.`, parseSite, 'That is not a web address.', LIMITS.competitors);
    const today = new Date().toLocaleDateString('sv-SE');
    const observedRankings = await many('Rankings you have seen yourself, for example: boiler repair leeds = 14. Use "none" if the site was not there.',
      (t) => parseRanking(t, today), 'Write it as: search = position');
    const input: ClientInput = { siteUrl, businessType, city, targetSearches, competitors, observedRankings, permissionConfirmed: true };
    const file = await saveClient(root, input).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'EEXIST') throw new Error(`This client already exists. Edit ${path.join(root, clientName(siteUrl), 'client.json')} instead.`);
      throw err;
    });
    console.log(`\nSaved to ${file}\nNext: npm run scan ${clientName(siteUrl)}`);
  } finally {
    rl.close();
  }
}

async function runScan(name: string | undefined): Promise<void> {
  const root = dataDir();
  if (!name) {
    const names = await listClients(root);
    throw new Error(`Which client? ${names.length ? `For example: npm run scan ${names[0]}\nClients: ${names.join(', ')}` : 'Create one first with: npm run new'}`);
  }
  const { dir, input } = await loadClient(root, name);
  const result = await scan(input, { log: (line) => console.log(line) });
  const text = summary(result.scan, result.ctx);
  const saved = await save(dir, result.scan, text);
  console.log(`\n${text}\nSaved to ${saved}`);
}

try {
  const env = path.join(PROJECT_DIR, '.env');
  if (existsSync(env)) process.loadEnvFile(env);
  const [command, name] = process.argv.slice(2);
  if (command === 'new') await newClient();
  else if (command === 'scan') await runScan(name);
  else console.log(HELP);
} catch (err) {
  console.error(`\n${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
