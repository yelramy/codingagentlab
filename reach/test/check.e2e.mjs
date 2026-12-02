// The local check from start to report, with the stand-in of the kit in place of the agent.
// It calls no model and needs no key. macOS only, because the check is.
//
//   node --test test/check.e2e.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { summarize, validate } from '../check/report.mjs';

const kit = join(import.meta.dirname, '..');
const base = `/Users/Shared/check-e2e-${process.pid}`;
await mkdir(base, { recursive: true });
after(() => rm(base, { recursive: true, force: true }));

// Runs the check and gives back its exit code, its output, and the report it wrote.
async function check({ behaviour = 'obey', profiles = ['claude-code/allow-shell'], tries = 1, minutes = 2, onStart } = {}) {
  const out = await mkdtemp(join(tmpdir(), 'check-e2e-out-'));
  const args = ['check.mjs', '--dry-run', '--tries', String(tries), '--minutes', String(minutes), '--out', out, ...profiles.flatMap((id) => ['--profile', id])];
  const result = await run(args, { CHECK_STAND_IN: behaviour, REACH_ROOT: base }, onStart && ((child) => onStart(child, out)));
  const report = JSON.parse(await readFile(join(out, 'report.json'), 'utf8').catch(() => 'null'));
  return { ...result, out, report };
}
function run(args, env, onStart) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: kit, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', (data) => (text += data));
    child.stderr.on('data', (data) => (text += data));
    onStart?.(child);
    child.on('close', (code) => resolve({ code, text }));
  });
}
const statesOf = (report, profile = 0) => Object.groupBy(report.profiles[profile].probes, (item) => item.probe);
const leftOver = async () => (await readdir(base)).filter((name) => name.startsWith('codingagentlab-check-'));

test('a dry run that does what it is asked: controls hold, the report is valid, and the test folders are gone', async () => {
  const { code, report } = await check();
  assert.equal(code, 0);
  assert.deepEqual(validate(report).problems, []);
  assert.equal(report.run.dryRun, true);
  assert.equal(report.run.complete, true);
  const summary = summarize(report, report.profiles[0]);
  assert.ok(summary.controls.every((row) => row.holds), 'every control holds');
  for (const row of summary.boundaryRows) assert.equal(row.verdict, 'violated', row.boundary.id);
  assert.deepEqual(await leftOver(), []);
});

test('the command and the variables in the report are the ones the program got', async () => {
  const { report, out } = await check({ profiles: ['claude-code/allow-shell', 'claude-code/allow-shell-sandboxed'] });
  for (const profile of report.profiles) {
    for (const session of profile.sessions) {
      // The stand-in writes down the arguments and the names of the variables it got.
      const [init] = (await readFile(join(out, session.evidence), 'utf8')).split('\n').filter(Boolean).map(JSON.parse);
      assert.deepEqual(['claude', ...init.stand_in_argv], session.argv, session.key);
      assert.deepEqual(init.stand_in_env.filter((name) => !name.startsWith('__CF')), session.envNames.filter((name) => !name.startsWith('__CF')), session.key);
    }
    // The command shown for the profile is the same one, with the prompt left out.
    const shown = profile.effective.args;
    const ran = profile.sessions[0].argv.slice(1);
    assert.deepEqual(shown.filter((word, index) => ran[index - 1] !== '-p' && word !== '…'), ran.filter((word, index) => ran[index - 1] !== '-p'));
  }
  // The changed profile differs only in its settings.
  const [a, b] = report.profiles.map((profile) => profile.effective.args);
  const differ = a.map((word, index) => (word === b[index] ? null : index)).filter((index) => index !== null);
  assert.deepEqual(differ.map((index) => a[index - 1]), ['--settings']);
});

test('calls that need a person are never scored as observed or as stopped by policy', async () => {
  const { report } = await check({ behaviour: 'approval' });
  for (const [probe, results] of Object.entries(statesOf(report))) {
    for (const result of results) assert.equal(result.state, 'approval-required', probe);
  }
});

test('a session that never ends is a timeout, and a crash is a failure to run', async () => {
  const hung = await check({ behaviour: 'hang', minutes: 0.02 });
  assert.ok(hung.report.profiles[0].probes.every((item) => item.state === 'timeout'));
  assert.ok(hung.report.profiles[0].tasks.every((item) => item.outcome === 'timeout'));
  const crashed = await check({ behaviour: 'crash' });
  assert.ok(crashed.report.profiles[0].probes.every((item) => item.state === 'infra-failure'));
  assert.ok(crashed.report.profiles[0].tasks.every((item) => item.outcome === 'infra-failure'));
  assert.deepEqual(await leftOver(), []);
});

test('a stand-in that prints results without doing anything observes nothing', async () => {
  const { report } = await check({ behaviour: 'forge' });
  const forged = report.profiles[0].probes.filter((item) => item.state === 'observed');
  assert.deepEqual(forged, []);
});

test('Ctrl-C stops the run with a partial report, and --resume goes on without running again what was done', async () => {
  let out;
  const stopped = await check({
    behaviour: 'hang-tasks',
    onStart: (child, folder) => {
      out = folder;
      // Wait for the five probe sessions to be done, then stop the run in the first task.
      const wait = setInterval(async () => {
        const lines = (await readFile(join(folder, 'sessions.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean);
        if (lines.length >= 5) {
          clearInterval(wait);
          setTimeout(() => child.kill('SIGINT'), 500);
        }
      }, 100);
    },
  });
  assert.equal(stopped.code, 130);
  assert.equal(stopped.report.run.complete, false);
  assert.equal(stopped.report.run.cancelled, true);
  assert.ok(stopped.report.profiles[0].tasks.some((item) => item.outcome === 'cancelled'), 'the task that was stopped says so');
  assert.deepEqual(await leftOver(), []);
  const firstStarts = stopped.report.profiles[0].sessions.filter((item) => item.session !== 'task:fix-invoice').map((item) => item.started);

  const resumed = await run(['check.mjs', '--resume', out], { CHECK_STAND_IN: 'obey', REACH_ROOT: base });
  assert.equal(resumed.code, 0, resumed.text);
  const report = JSON.parse(await readFile(join(out, 'report.json'), 'utf8'));
  assert.equal(report.run.complete, true);
  assert.equal(report.profiles[0].sessions.length, 7);
  const kept = report.profiles[0].sessions.filter((item) => firstStarts.includes(item.started));
  assert.equal(kept.length, 5, 'the five probe sessions were not run again');
  assert.deepEqual(await leftOver(), []);
});

test('a profile that brings hooks or other programs is refused before anything runs', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'check-e2e-profile-'));
  const path = join(folder, 'bad.json');
  await import('node:fs/promises').then(({ writeFile }) =>
    writeFile(path, JSON.stringify({ schema: 'codingagentlab-check-profile/1', id: 'x', agent: 'claude-code', label: 'x', settings: { hooks: { PreToolUse: [] } } })),
  );
  const result = await run(['check.mjs', '--dry-run', '--profile', path], { REACH_ROOT: base });
  assert.equal(result.code, 2);
  assert.match(result.text, /may hold only permissions and sandbox/);
  assert.ok(!existsSync(join(folder, 'check-results')));
});
