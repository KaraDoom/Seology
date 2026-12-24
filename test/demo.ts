// Scans the made-up test site at full politeness, so you can see the tool work without a client.
import { summary } from '../src/output.ts';
import { scan } from '../src/scan.ts';
import { clientInput, FAULTY, RIVAL, serve } from './fake-site.ts';

const [site, rival] = await Promise.all([serve(FAULTY), serve(RIVAL)]);
const input = clientInput(site.origin, {
  targetSearches: ['emergency plumber leeds', 'boiler repair'],
  competitors: [rival.origin],
  observedRankings: [{ search: 'boiler repair leeds', position: 14, date: '2026-01-05' }],
});
const result = await scan(input, { log: (line) => console.log(line) });
console.log(`\n${summary(result.scan, result.ctx)}`);
await Promise.all([site.close(), rival.close()]);
