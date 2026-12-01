// Makes the commit that is published first: one commit with no history behind it, holding
// what `git archive` gives for the branch that is checked out. That is every committed
// file, without the private notes that .gitattributes marks as export-ignore.
//
//   node scripts/release.mjs
//       makes or moves the local branch "release". It pushes nothing.
//   node scripts/release.mjs --holder "Name"
//       first adds a LICENSE file, the MIT license with that name as the holder, in a commit
//   node scripts/release.mjs --contact someone@example.com
//       first sets where readers can send corrections, in a commit
//   node scripts/release.mjs --author "Name <address>"
//       the name on the public commit. Without it, the commit carries the name of the
//       project and the address git is set up with, and no name of a person.
//   node scripts/release.mjs --word <text> --secret <file>
//       passed on to scripts/check-release.mjs: a name that must stay private, a key file
//
// Before it makes the commit it runs the tests, builds the site, and runs
// scripts/check-release.mjs. It stops at the first thing that fails.
//
// This is for the first publication. After that, the public branch has a history of its own,
// and later work goes on top of it as usual commits.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

const project = dirname(import.meta.dirname);
const { values: flags } = parseArgs({
  options: {
    holder: { type: 'string' },
    contact: { type: 'string' },
    author: { type: 'string' },
    branch: { type: 'string', default: 'release' },
    word: { type: 'string', multiple: true, default: [] },
    secret: { type: 'string', multiple: true, default: [] },
  },
});
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: project, encoding: 'utf8', maxBuffer: 2 ** 28, ...options }).trim();
const git = (...args) => run('git', args);
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

if (git('status', '--porcelain')) stop('There are changes that are not committed. Commit them or put them away first.');
const from = git('rev-parse', '--abbrev-ref', 'HEAD');
if (from === flags.branch) stop(`The branch "${flags.branch}" is checked out. Run this from the branch that holds the work.`);

const mit = (year, holder) => `MIT License

Copyright (c) ${year} ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

if (flags.holder) {
  const license = join(project, 'LICENSE');
  if (existsSync(license)) stop('There is a LICENSE file already. Change it by hand if the holder is wrong.');
  writeFileSync(license, mit(new Date().getFullYear(), flags.holder));
  const manifest = join(project, 'package.json');
  const data = JSON.parse(readFileSync(manifest, 'utf8'));
  writeFileSync(manifest, `${JSON.stringify({ ...data, license: 'MIT' }, null, 2)}\n`);
  git('add', 'LICENSE', 'package.json');
  git('commit', '--quiet', '--message', 'Add the MIT license');
  console.log(`Added LICENSE: MIT, copyright ${new Date().getFullYear()} ${flags.holder}.`);
}

if (flags.contact) {
  const file = join(project, 'src', 'site.ts');
  const text = readFileSync(file, 'utf8');
  if (!/contact: '[^']*',/.test(text)) stop('src/site.ts has no line for the contact.');
  if (flags.contact.includes("'")) stop('The contact must not hold a quote mark.');
  writeFileSync(file, text.replace(/contact: '[^']*',/, `contact: '${flags.contact}',`));
  if (git('status', '--porcelain')) {
    git('add', 'src/site.ts');
    git('commit', '--quiet', '--message', 'Set the address for corrections');
  }
  console.log(`The pages now name this contact for corrections: ${flags.contact}`);
}

const step = (name, command, args) => {
  try {
    run(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    console.log(`ok: ${name}`);
  } catch (error) {
    stop(`FAILED: ${name}\n${`${error.stdout ?? ''}${error.stderr ?? ''}`.split('\n').slice(-25).join('\n')}`);
  }
};
const extra = [...flags.word.flatMap((word) => ['--word', word]), ...flags.secret.flatMap((file) => ['--secret', file])];
step('tests', 'npm', ['test']);
step('build of the site', 'npm', ['run', 'build']);
step('links inside the built site', 'npm', ['run', 'links']);
step('what search engines and AI systems get from the built site', 'npm', ['run', 'pages']);
step('nothing private in the built site', process.execPath, ['scripts/check-release.mjs', '--dir', 'dist', ...extra]);
step('nothing private in what would be published', process.execPath, ['scripts/check-release.mjs', ...extra]);

// One commit without a parent, holding exactly the files that `git archive` gives.
const work = mkdtempSync(join(tmpdir(), 'release-'));
let commit;
try {
  const tree = join(work, 'tree');
  run('sh', ['-c', `mkdir -p "${tree}" && git archive HEAD | tar -x -C "${tree}"`]);
  // The files are added to an index of their own, so that the index of the work is not touched.
  const env = { ...process.env, GIT_DIR: git('rev-parse', '--absolute-git-dir'), GIT_INDEX_FILE: join(work, 'index'), GIT_WORK_TREE: tree };
  run('git', ['add', '--all', '--force', '.'], { cwd: tree, env });
  const written = run('git', ['write-tree'], { cwd: tree, env });
  // A name of a person goes on the public commit only when it is asked for.
  const who = /^(.*?)\s*<([^>]+)>$/.exec(flags.author ?? `CodingAgentLab <${git('config', 'user.email')}>`);
  if (!who) stop('Give the author as "Name <address>".');
  const names = { GIT_AUTHOR_NAME: who[1], GIT_AUTHOR_EMAIL: who[2], GIT_COMMITTER_NAME: who[1], GIT_COMMITTER_EMAIL: who[2] };
  commit = run('git', ['commit-tree', written, '-m', 'CodingAgentLab: the reach test, its results, and the site\n\nThe first public version. Earlier work was done in a private working history.'], {
    env: { ...process.env, ...names },
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
git('branch', '--force', flags.branch, commit);

// The branch must hold the same files as the work it was made from, and nothing behind it.
const files = (ref) => run('sh', ['-c', `git archive "${ref}" | tar -t | sort`]);
if (files(flags.branch) !== files('HEAD')) stop(`The files of "${flags.branch}" are not the files that git archive gives for ${from}.`);
step(`"${flags.branch}" is one commit with nothing private in it`, process.execPath, ['scripts/check-release.mjs', '--ref', flags.branch, '--single', ...extra]);

console.log(`\nThe branch "${flags.branch}" is now one commit, ${commit.slice(0, 7)}, made from ${from} at ${git('rev-parse', '--short', 'HEAD')}.`);
console.log(`It holds ${files(flags.branch).split('\n').filter((line) => line && !line.endsWith('/')).length} files. The name on it: ${git('log', '-1', '--format=%an <%ae>', flags.branch)}`);
if (!existsSync(join(project, 'LICENSE'))) console.log('It has no LICENSE file yet. Run this again with --holder "Name" once the holder is known.');
console.log('Nothing was pushed.');
