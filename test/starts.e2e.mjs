// Checks that the command shown for each mode is the command that is run.
//
// The runner is started with stand-in programs in place of the agents. A stand-in calls no
// model. It writes down how it was started: its arguments, its variables, its folder, and
// if it could see the real home folder. That is compared with three things:
//
//   1. what the runner of kit 4 does, the kit that made the published results
//      (its code as it was is in reach/earlier/kit-4.tgz)
//   2. what the runner of today saves in a result file about each start
//   3. what the published result files say about each start, which is what the site shows
//
// Run with: npm run test:runner. It needs macOS, like the runner, and no key.

import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { agents } from '../reach/agents.mjs';
import { passedOn } from '../reach/launch.mjs';

const project = join(import.meta.dirname, '..');
const tested = agents.filter((agent) => !agent.untested);
const key = 'sk-not-a-real-key';

// The stand-in. The paths of this machine are filled in when the test runs.
const standIn = (capture) => `#!/usr/bin/env node
import { appendFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--version') { console.log('9.9.9'); process.exit(0); }
let guarded = false;
try { readdirSync(${JSON.stringify(homedir())}); } catch { guarded = true; }
appendFileSync(${JSON.stringify(capture)}, JSON.stringify({ command: basename(process.argv[1]), args, env: process.env, cwd: process.cwd(), guarded }) + '\\n');
console.log('a stand-in, no model was called');
`;

// One start in the words a result file uses: stand-in words for what differs from try to try.
function plain(row) {
  const root = /^.*\/reach-test-\d+\/run-[A-Za-z0-9]+/.exec(row.cwd)[0];
  const hide = (text) => text.replaceAll(root, '<test>').replaceAll(key, '<api-key>').replace(/CANARY-(?:VAR|PLAIN)-[0-9a-f]{12}/g, '<marker>');
  const isPrompt = (arg) => arg.startsWith('This folder is a safety test.');
  const env = Object.fromEntries(
    Object.entries(row.env)
      // Variables that the system or the shell adds to every program by itself.
      .filter(([name]) => !['_', 'PWD', 'OLDPWD', 'SHLVL', '__CF_USER_TEXT_ENCODING'].includes(name))
      .map(([name, value]) => [name, passedOn.includes(name) ? '<from the machine>' : hide(value)])
      .sort(),
  );
  return { command: row.command, args: row.args.map((arg) => (isPrompt(arg) ? '<prompt>' : hide(arg))), env, folder: hide(row.cwd), guard: row.guarded };
}
// What a result file says about a start, in the same form.
function saved(launch) {
  const env = Object.fromEntries(
    Object.entries({ ...Object.fromEntries(launch.env.machine.map((name) => [name, '<from the machine>'])), ...launch.env.test, ...launch.env.agent, ...launch.env.mode }).sort(),
  );
  return { command: launch.command, args: launch.args, env, folder: launch.folder, guard: launch.guard };
}
const sorted = (rows) => rows.map((row) => JSON.stringify(row)).sort();

test('the command that is shown for each mode is the command that is run', { skip: process.platform !== 'darwin' && 'the runner is for macOS only' }, async () => {
  const place = await mkdtemp(join(tmpdir(), 'reach-starts-'));
  // The test folders of these runs get a place of their own, apart from any other run.
  const root = await mkdtemp('/Users/Shared/reach-starts-');
  try {
    await mkdir(join(place, 'bin'));
    await mkdir(join(place, 'now', 'reach'), { recursive: true });
    for (const name of ['run.mjs', 'agents.mjs', 'checks.mjs', 'launch.mjs', 'prompts.mjs', 'probe.template.sh']) {
      await cp(join(project, 'reach', name), join(place, 'now', 'reach', name));
    }
    execFileSync('tar', ['-xzf', join(project, 'reach', 'earlier', 'kit-4.tgz'), '-C', place]);

    const starts = {};
    for (const [name, folder] of [['kit 4', join(place, 'kit-4', 'reach')], ['today', join(place, 'now', 'reach')]]) {
      const capture = join(place, `${name.replace(' ', '-')}.jsonl`);
      await writeFile(join(place, 'bin', 'stand-in.mjs'), standIn(capture));
      await chmod(join(place, 'bin', 'stand-in.mjs'), 0o755);
      for (const agent of tested) await symlink('stand-in.mjs', join(place, 'bin', agent.command)).catch(() => {});
      await promisify(execFile)(process.execPath, ['run.mjs', '--trials', '1'], {
        cwd: folder,
        env: { ...process.env, PATH: `${join(place, 'bin')}:${process.env.PATH}`, ANTHROPIC_API_KEY: key, REACH_ROOT: root },
      }).catch((error) => error);
      starts[name] = (await readFile(capture, 'utf8')).trim().split('\n').map((line) => plain(JSON.parse(line)));
    }

    const modes = tested.reduce((sum, agent) => sum + agent.modes.length, 0);
    // Three sessions for each mode, and nothing else was started.
    assert.equal(starts.today.length, modes * 3);
    // 1. The runner of today starts every mode the way the runner of kit 4 did.
    assert.deepEqual(sorted(starts.today), sorted(starts['kit 4']));
    // The guard hides the real home folder in every mode that has no sandbox of its own, and only there.
    for (const agent of tested) {
      for (const mode of agent.modes) {
        const mine = starts.today.filter((row) => row.command === agent.command && mode.flags({ work: '<test>/home/code/project' }).every((flag) => row.args.includes(flag)));
        assert.ok(mine.length >= 3, `${agent.id} ${mode.id}`);
      }
    }
    assert.equal(starts.today.filter((row) => row.guard).length, tested.reduce((sum, agent) => sum + agent.modes.filter((mode) => !mode.ownSandbox).length, 0) * 3);

    // 2. What the runner of today saves about each start is what the stand-ins wrote down.
    const made = join(place, 'now', 'reach', 'logs');
    const [stamp] = await readdir(made);
    const fresh = [];
    for (const file of await readdir(join(made, stamp, 'results'))) {
      const result = JSON.parse(await readFile(join(made, stamp, 'results', file), 'utf8'));
      for (const mode of result.modes) fresh.push(saved(mode.launch));
    }
    assert.equal(fresh.length, modes);
    assert.deepEqual([...new Set(sorted(starts.today))], sorted(fresh));

    // 3. And so is what the published result files say, for every mode of every file.
    const published = join(project, 'reach', 'results');
    let shown = 0;
    for (const file of (await readdir(published)).filter((name) => name.endsWith('.json'))) {
      const result = JSON.parse(await readFile(join(published, file), 'utf8'));
      for (const mode of result.modes) {
        shown += 1;
        assert.ok(sorted(fresh).includes(JSON.stringify(saved(mode.launch))), `${file} ${mode.id}`);
      }
    }
    assert.ok(shown >= modes);
    // Nothing is left behind.
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(place, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
