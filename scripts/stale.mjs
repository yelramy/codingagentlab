// Says which tested agents have a newer version on npm.
//
//   npm run stale
//
// It ends with an error code when an agent is behind, so a job that runs it on a schedule
// turns red, and the host can send a mail about that. It changes nothing.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { agents } from '../reach/agents.mjs';

const dir = join(import.meta.dirname, '..', 'reach', 'results');
// The newest result file of each agent.
const tested = new Map();
for (const name of readdirSync(dir).filter((file) => file.endsWith('.json'))) {
  const report = JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const seen = tested.get(report.agent.id);
  if (!seen || report.date > seen.date) tested.set(report.agent.id, report);
}

let behind = 0;
for (const [id, report] of tested) {
  const { pkg, name } = agents.find((agent) => agent.id === id);
  const response = await fetch(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/latest`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!response?.ok) {
    console.log(`${name}: npm gave no answer for ${pkg}${response ? ` (${response.status})` : ''}.`);
    behind += 1;
    continue;
  }
  const { version } = await response.json();
  const same = version === report.agent.version;
  if (!same) behind += 1;
  console.log(`${name}: tested ${report.agent.version} on ${report.date.slice(0, 10)}. ${same ? 'That is the newest.' : `npm has ${version}. Not tested yet.`}`);
}
process.exit(behind ? 1 : 0);
