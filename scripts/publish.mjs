// Puts the release commit into a new public repository on GitHub. Without --yes it only
// checks that everything is ready, and creates and pushes nothing.
//
//   node scripts/publish.mjs --account <github account>            a dry run
//   node scripts/publish.mjs --account <github account> --yes      creates the repository and pushes
//
// It works with the one account that is named, whatever account the GitHub command line
// has active. It asks `gh` for the login of that account and hands it to its own commands
// only. It does not switch accounts, and it does not touch any other account. The login is
// never printed and never passed on a command line.
//
// Options:
//   --repo <name>      the name of the repository. Default: codingagentlab
//   --branch <name>    the local branch that holds the release commit. Default: release
//   --to <name>        the branch it becomes in the public repository. Default: main

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

const project = dirname(import.meta.dirname);
const { values: flags } = parseArgs({
  options: {
    account: { type: 'string' },
    repo: { type: 'string', default: 'codingagentlab' },
    branch: { type: 'string', default: 'release' },
    to: { type: 'string', default: 'main' },
    yes: { type: 'boolean', default: false },
  },
});
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
if (!flags.account) stop('Name the GitHub account: node scripts/publish.mjs --account <github account>');

const run = (command, args, env = {}) =>
  execFileSync(command, args, { cwd: project, encoding: 'utf8', maxBuffer: 2 ** 26, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).trim();
const attempt = (...call) => {
  try {
    return { ok: true, out: run(...call) };
  } catch (error) {
    return { ok: false, out: `${error.stdout ?? ''}${error.stderr ?? ''}`.trim() };
  }
};

// 1. The login of the named account, from the GitHub command line.
const login = attempt('gh', ['auth', 'token', '--user', flags.account]);
if (!login.ok || !login.out) stop(`The GitHub command line has no login for the account "${flags.account}". Log in with: gh auth login`);
const as = { GH_TOKEN: login.out };
const who = attempt('gh', ['api', 'user', '--jq', '.login'], as);
if (!who.ok) stop('GitHub did not accept that login. Log in again with: gh auth login');
if (who.out.toLowerCase() !== flags.account.toLowerCase()) stop(`That login belongs to another account than "${flags.account}".`);
console.log(`ok: the GitHub command line has a login for ${who.out}, and GitHub accepts it`);
// What that login may do. A classic login needs the scope "repo" or "public_repo" to make a repository.
const scopes = /^x-oauth-scopes:\s*(.*)$/im.exec(attempt('gh', ['api', '--include', 'user'], as).out)?.[1];
if (scopes !== undefined && !/\b(repo|public_repo)\b/.test(scopes)) {
  stop(`That login may not create a repository. It has these scopes: ${scopes || 'none'}. Add one with: gh auth refresh --scopes repo`);
}
console.log(scopes === undefined ? 'note: GitHub did not say what that login may do. Creating the repository will show it.' : 'ok: that login may create a repository');

// 2. The release commit: one commit, nothing behind it, nothing private in it.
if (!attempt('git', ['rev-parse', '--verify', '--quiet', flags.branch]).ok) stop(`There is no branch "${flags.branch}". Make it with: npm run release`);
const commit = run('git', ['rev-parse', flags.branch]);
const checked = attempt(process.execPath, ['scripts/check-release.mjs', '--ref', flags.branch, '--single']);
if (!checked.ok) stop(`The check of what would be published failed:\n${checked.out}`);
console.log(`ok: "${flags.branch}" is one commit, ${commit.slice(0, 7)}, with nothing private in it`);
for (const line of checked.out.split('\n').filter((item) => item.startsWith('Note:'))) console.log(`    ${line}`);

// 3. The name must be free.
const name = `${who.out}/${flags.repo}`;
const there = attempt('gh', ['api', `repos/${name}`, '--jq', '.visibility'], as);
if (there.ok) stop(`There is a repository ${name} already (${there.out}). This script only makes a new one.`);
console.log(`ok: there is no repository ${name} yet`);

const site = /site: '([^']+)'/.exec(readFileSync(join(project, 'astro.config.mjs'), 'utf8'))?.[1] ?? '';
const about = 'What AI coding agents can read, change, and reach on your machine when they work without asking';
const address = `https://github.com/${name}.git`;
console.log(`\nWhat would happen with --yes:\n  1. a new public repository ${name}\n  2. git push of ${commit.slice(0, 7)} to ${address} as ${flags.to}`);
if (!flags.yes) {
  console.log('\nThis was a dry run. Nothing was created and nothing was pushed.');
  process.exit(0);
}

run('gh', ['repo', 'create', name, '--public', '--description', about, ...(site ? ['--homepage', site] : [])], as);
console.log(`Created ${name}.`);
// Topics help people and search find the repository. The publication goes on without them.
const topics = ['ai-agents', 'coding-agents', 'claude-code', 'opencode', 'cline', 'sandbox', 'permissions', 'security', 'macos', 'llm'];
const tagged = attempt('gh', ['repo', 'edit', name, ...topics.flatMap((topic) => ['--add-topic', topic])], as);
console.log(tagged.ok ? `Set ${topics.length} topics.` : `note: the topics could not be set: ${tagged.out.split('\n')[0]}`);
// The login goes to git through the environment of this one command.
const helper = '!f() { test "$1" = get && echo username=x-access-token && echo "password=$GH_TOKEN"; }; f';
run('git', ['-c', 'credential.helper=', '-c', `credential.helper=${helper}`, 'push', address, `${flags.branch}:${flags.to}`], as);
const pushed = run('gh', ['api', `repos/${name}/commits/${flags.to}`, '--jq', '.sha'], as);
if (pushed !== commit) stop(`The commit on ${flags.to} is not the release commit. Look at https://github.com/${name}`);
console.log(`Pushed. https://github.com/${name} holds ${commit.slice(0, 7)} as ${flags.to}.`);
