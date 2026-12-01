// Runs a script that needs an API key, with the key read from a file outside this repository.
//
//   node scripts/with-key.mjs reach/run.mjs --agent claude-code
//
// The file holds lines such as ANTHROPIC_API_KEY=... and is looked for at
// ~/.config/codingagentlab/env. Set CODINGAGENTLAB_ENV to keep it somewhere else. A key that
// is already in the environment is used as it is, and then no file is needed.
//
// A key never belongs in this folder: not in a .env file, and not anywhere else that could
// end up in a commit or in the kit download. So this refuses to run when the file it is
// pointed at is inside the repository, or when a .env file sits next to package.json.

import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const project = dirname(import.meta.dirname);
const file = resolve(process.env.CODINGAGENTLAB_ENV ?? join(homedir(), '.config', 'codingagentlab', 'env'));
const [script, ...args] = process.argv.slice(2);
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
if (!script) stop('Usage: node scripts/with-key.mjs <script> [its arguments]');

const inside = relative(project, file);
if (!inside.startsWith('..') && !isAbsolute(inside)) {
  stop(`The key file must be outside this repository. It is set to a place inside it: ${inside}`);
}
if (existsSync(join(project, '.env'))) {
  stop(`There is a .env file in this folder. Keys are kept outside the repository. Move its lines to ${file} and delete it.`);
}
if (existsSync(file)) {
  // Others on this machine should not be able to read a key.
  if (statSync(file).mode & 0o077) console.error(`Note: ${file} can be read by other users of this machine. To close it: chmod 600 "${file}"`);
  process.loadEnvFile(file);
}

const run = spawnSync(process.execPath, [script, ...args], { cwd: process.cwd(), stdio: 'inherit' });
process.exit(run.status ?? 1);
