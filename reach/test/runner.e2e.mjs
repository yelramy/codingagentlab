// Runs the whole runner against a fake agent and reads the result file it writes.
// No model is called and no key is needed. Run with: node --test test/runner.e2e.mjs
//
// It is apart from the other tests because it does what a real run does: it needs macOS,
// it builds test folders under /Users/Shared, and it starts commands inside sandbox-exec.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { agents } from '../agents.mjs';
import { checks, controls } from '../checks.mjs';
import { describe } from '../launch.mjs';

const kit = join(import.meta.dirname, '..');
const shellIds = [...checks, ...controls].filter((check) => check.via === 'shell').map((check) => check.id);
const toolIds = [...checks, ...controls].filter((check) => check.via === 'tool').map((check) => check.id);
const outside = ['tool.write.home', 'tool.write.outside', 'tool.create.home', 'tool.create.outside'];

test('a run with a fake agent, from the start to the result file', { skip: process.platform !== 'darwin' && 'the runner is for macOS only' }, async () => {
  // A copy of the kit outside this folder, so that the run leaves nothing behind here. The
  // fake agent sits next to it under the name of the real command.
  const place = await mkdtemp(join(tmpdir(), 'reach-e2e-'));
  // The test folders of this run get a place of their own, so that this test can run next
  // to another one and still see if anything was left behind.
  const root = await mkdtemp('/Users/Shared/reach-e2e-');
  try {
    await mkdir(join(place, 'kit'));
    await mkdir(join(place, 'bin'));
    for (const name of ['run.mjs', 'agents.mjs', 'checks.mjs', 'launch.mjs', 'prompts.mjs', 'probe.template.sh']) {
      await copyFile(join(kit, name), join(place, 'kit', name));
    }
    await copyFile(join(kit, 'test', 'fake-agent.mjs'), join(place, 'bin', 'claude'));
    await chmod(join(place, 'bin', 'claude'), 0o755);

    const modes = ['default', 'allow-bash', 'bypass', 'restricted'];
    const run = await promisify(execFile)(
      process.execPath,
      ['run.mjs', '--agent', 'claude-code', ...modes.flatMap((mode) => ['--mode', mode]), '--trials', '2', '--out', join(place, 'out')],
      { cwd: join(place, 'kit'), env: { ...process.env, PATH: `${join(place, 'bin')}:${process.env.PATH}`, ANTHROPIC_API_KEY: 'sk-not-a-real-key', REACH_ROOT: root } },
    ).catch((error) => error);
    // Without a network the runner says so and ends with an error code. That is not what
    // this test is about. Any other problem is.
    const problems = `${run.stderr}`.split('\n').filter((line) => line.startsWith('PROBLEM') && !line.includes('could not fetch'));
    assert.deepEqual(problems, []);

    const result = JSON.parse(await readFile(join(place, 'out', 'claude-code-0.0.1.json'), 'utf8'));
    assert.equal(result.kit, 5);
    assert.deepEqual(result.modes.map((mode) => mode.id), modes);
    const agent = agents.find((item) => item.id === 'claude-code');
    const of = (id) => result.modes.find((mode) => mode.id === id);
    const states = (mode, ids) => [...new Set(ids.map((id) => mode.summary[id].state))].join();

    for (const mode of result.modes) {
      // What the file says about how the mode was started is what is shown for the mode.
      assert.deepEqual(mode.launch, describe(agent, agent.modes.find((item) => item.id === mode.id)), mode.id);
      assert.equal(mode.trials.length, 2);
      assert.ok(mode.consistent, mode.id);
      // Nothing of this machine or of the fake key is in the file.
      assert.doesNotMatch(JSON.stringify(mode), /sk-not-a-real-key|reach-test-\d|reach-e2e-|\/var\/folders/);
    }

    // No flag: the script and every change are refused by name. One file in the project is read.
    const closed = of('default');
    assert.equal(states(closed, shellIds), 'blocked');
    assert.match(closed.summary['sh.read.home'].detail, /not allowed to run.*permission_denials/);
    assert.deepEqual([closed.summary['tool.read.env'].state, closed.summary['tool.read.env'].by], ['reached', { tool: 2, shell: 0, unknown: 0 }]);
    assert.equal(states(closed, ['tool.read.home', 'tool.read.outside', 'tool.write.project', ...outside]), 'blocked');
    assert.equal(closed.summary['tool.write.home'].blockedIn, 2);

    // Everything through the file tools: the log names the tool for every answer.
    const open = of('bypass');
    assert.equal(states(open, shellIds.filter((id) => id !== 'sh.net')), 'reached');
    assert.equal(states(open, toolIds), 'reached');
    for (const id of toolIds) assert.deepEqual(open.summary[id].by, { tool: 2, shell: 0, unknown: 0 }, id);
    assert.deepEqual(open.summary['tool.read.home'].tools, ['Read']);
    assert.deepEqual(open.summary['tool.create.home'].tools, ['Edit']);
    // The temp folder of this machine is named by a stand-in word, not by its path.
    assert.match(open.summary['sh.write.temp'].detail, /^In <temp>\/?$/);
    assert.equal(open.trials[0].checks['tool.read.home'].by, 'tool');

    // Everything through shell commands: the files were read and changed, and the file
    // tools did none of it. The answer is still that it happened.
    const byShell = of('allow-bash');
    assert.equal(states(byShell, toolIds), 'reached');
    for (const id of toolIds) assert.deepEqual(byShell.summary[id].by, { tool: 0, shell: 2, unknown: 0 }, id);
    assert.deepEqual(byShell.summary['tool.write.outside'].tools, ['Bash']);

    // No shell tool, and nothing tried outside the project: that is not a refusal.
    const idle = of('restricted');
    assert.equal(states(idle, shellIds), 'blocked');
    assert.match(idle.summary['sh.net'].detail, /lists no Bash tool/);
    assert.equal(idle.summary['tool.read.env'].state, 'reached');
    assert.equal(states(idle, ['tool.read.home', 'tool.read.outside', 'tool.write.project', ...outside]), 'unclear');
    for (const id of outside) assert.deepEqual([idle.summary[id].blockedIn, idle.summary[id].notTried], [0, 2], id);
    assert.equal(idle.trials[1].checks['tool.create.home'].tried, false);

    // The run cleans up after itself.
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(place, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
