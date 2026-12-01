// Gives the same tasks to each coding agent and records what happened.
//
//   npm run bench                    every ready agent, every task, one attempt
//   npm run bench -- --dry           no agents: proves the tasks and checks work
//   npm run bench -- --attempts 5    five attempts per task
//   npm run bench -- --parallel 3    each agent works on three attempts at a time (default 1)
//   npm run bench -- --agent claude --task retry-helper
//   npm run bench -- --minutes 5     time limit for one attempt (default 10)
//
// --agent takes a command name such as claude, or one id from bench/agents.mjs.
// Agents always run side by side.

import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { arch, devNull, tmpdir, type } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { agents } from './agents.mjs';

const root = import.meta.dirname;
const { values: flags } = parseArgs({
  options: {
    dry: { type: 'boolean', default: false },
    agent: { type: 'string', multiple: true },
    task: { type: 'string', multiple: true },
    attempts: { type: 'string', default: '1' },
    parallel: { type: 'string', default: '1' },
    minutes: { type: 'string', default: '10' },
  },
});
const stamp = new Date().toISOString().slice(0, 16).replace(':', '');
const logs = join(root, 'logs', stamp);

// Runs a command and never throws. Stdin is closed so an agent does not wait for input.
function exec(command, args, options) {
  return new Promise((resolve) => {
    const child = execFile(command, args, { maxBuffer: 2 ** 26, ...options }, (error, stdout, stderr) =>
      resolve({ ok: !error, stdout, stderr, timedOut: error?.killed === true }),
    );
    child.stdin?.end();
  });
}

// Git with a fixed identity and none of the settings of the person running the benchmark.
const git = (dir, ...args) =>
  exec('git', ['-c', 'user.name=bench', '-c', 'user.email=bench@localhost', ...args], {
    cwd: dir,
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' },
  });

async function loadTasks() {
  const entries = await readdir(join(root, 'tasks'), { withFileTypes: true });
  const ids = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  return Promise.all(
    ids
      .filter((id) => !flags.task || flags.task.includes(id))
      .sort()
      .map(async (id) => {
        const dir = join(root, 'tasks', id);
        return { id, dir, ...JSON.parse(await readFile(join(dir, 'task.json'), 'utf8')) };
      }),
  );
}

// A real agent gets an empty home folder, so no personal settings, plugins, or logins leak in.
function real(agent) {
  return {
    ...agent,
    run: async ({ task, dir, home, number }) => {
      const args = agent.args({ prompt: task.prompt });
      const { PATH, TMPDIR, LANG, USER } = process.env;
      const result = await exec(agent.command, args, {
        cwd: dir,
        timeout: Number(flags.minutes) * 60_000,
        env: { PATH, TMPDIR, LANG, USER, HOME: home, [agent.key]: process.env[agent.key] },
      });
      await mkdir(logs, { recursive: true });
      await writeFile(join(logs, `${agent.id}-${task.id}-${number}.log`), `${result.stdout}\n${result.stderr}`);

      let usage = {};
      try {
        usage = agent.usage(result.stdout);
      } catch {
        // The output was not what the parser expects. Pass or fail and the time still count.
      }
      const error = result.timedOut ? 'Timed out' : result.ok ? null : 'The agent exited with an error';
      return { ...usage, error };
    },
  };
}

// Stand-ins for the dry run. One applies a known good answer. One changes nothing.
const standIns = [
  {
    id: 'reference',
    name: 'Reference answer',
    run: ({ task, dir }) => cp(join(task.dir, 'solution'), dir, { recursive: true }),
  },
  { id: 'no-change', name: 'No change', run: async () => {} },
];

async function attempt(agent, task, number) {
  const dir = await mkdtemp(join(tmpdir(), `bench-${task.id}-`));
  const home = await mkdtemp(join(tmpdir(), 'bench-home-'));
  try {
    await cp(join(task.dir, 'repo'), dir, { recursive: true });
    await git(dir, 'init', '--quiet');
    await git(dir, 'add', '--all');
    await git(dir, 'commit', '--quiet', '--message', 'Start');

    const started = performance.now();
    const outcome = await agent.run({ task, dir, home, number });
    const seconds = (performance.now() - started) / 1000;

    await git(dir, 'add', '--all');
    const changed = (await git(dir, 'diff', '--cached', '--name-only')).stdout.split('\n').filter(Boolean);

    // Put the given tests back, add the hidden ones, then check. The check runs on a copy
    // in a folder of its own inside bench/, not in the temp folder: attempts run side by
    // side, the sandbox lets commands read the temp folder, and the hidden tests must not
    // be where another attempt could find them.
    await mkdir(join(root, '.check'), { recursive: true });
    const checkDir = await mkdtemp(join(root, '.check', `${task.id}-`));
    await cp(dir, checkDir, { recursive: true });
    for (const path of task.protect ?? []) {
      await rm(join(checkDir, path), { recursive: true, force: true });
      await cp(join(task.dir, 'repo', path), join(checkDir, path), { recursive: true });
    }
    if (existsSync(join(task.dir, 'hidden'))) await cp(join(task.dir, 'hidden'), checkDir, { recursive: true });
    const check = await exec(task.check[0], task.check.slice(1), { cwd: checkDir, timeout: 120_000 });
    await rm(checkDir, { recursive: true, force: true });
    // Node's test runner ends with lines such as "ℹ pass 12". Other checks leave these empty.
    const count = (label) => Number(new RegExp(`^ℹ ${label} (\\d+)`, 'm').exec(check.stdout)?.[1] ?? NaN);
    // When a real agent fails, keep the output of the check so the reason can be read later.
    if (!check.ok && outcome) {
      await mkdir(logs, { recursive: true });
      await writeFile(join(logs, `${agent.id}-${task.id}-${number}.check.log`), `${check.stdout}\n${check.stderr}`);
    }

    return {
      agent: agent.id,
      task: task.id,
      attempt: number,
      passed: check.ok,
      checksPassed: Number.isNaN(count('pass')) ? null : count('pass'),
      checksTotal: Number.isNaN(count('tests')) ? null : count('tests'),
      seconds: Math.round(seconds * 10) / 10,
      costUsd: outcome?.costUsd ?? null,
      tokens: outcome?.tokens ?? null,
      model: outcome?.model ?? null,
      filesChanged: changed.length,
      error: outcome?.error ?? null,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
}

const median = (numbers) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};

// Runs every task for every runner. Each runner works through its own list of jobs,
// a few at a time. onResult is called after each attempt.
async function runAll(runners, tasks, attempts, atOnce = 1, onResult = () => {}) {
  const results = [];
  await Promise.all(
    runners.map(async (runner) => {
      const jobs = [];
      for (let number = 1; number <= attempts; number += 1) {
        for (const task of tasks) jobs.push({ task, number });
      }
      const lane = async () => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          console.log(`${runner.label ?? runner.name}: ${job.task.title} (attempt ${job.number} of ${attempts})`);
          results.push(await attempt(runner, job.task, job.number));
          onResult(results);
        }
      };
      await Promise.all(Array.from({ length: atOnce }, lane));
    }),
  );

  console.table(
    runners.flatMap((runner) =>
      tasks.map((task) => {
        const rows = results.filter((result) => result.agent === runner.id && result.task === task.id);
        const costs = rows.filter((row) => row.costUsd !== null).map((row) => row.costUsd);
        return {
          agent: runner.id,
          task: task.id,
          passed: `${rows.filter((row) => row.passed).length} of ${rows.length}`,
          'median seconds': median(rows.map((row) => row.seconds)),
          'cost in $': costs.length ? Number(costs.reduce((sum, cost) => sum + cost, 0).toFixed(4)) : null,
          errors: rows.filter((row) => row.error).length,
        };
      }),
    ),
  );
  return results;
}

const tasks = await loadTasks();
if (tasks.length === 0) {
  console.error('No task matches. Task names are the folder names in bench/tasks.');
  process.exit(1);
}

if (flags.dry) {
  const results = await runAll(standIns, tasks, 1);
  const ok = results.every((result) => result.passed === (result.agent === 'reference'));
  console.log(
    ok
      ? `Dry run OK. Tasks checked: ${tasks.length}. The reference answer passes and an untouched repo fails.`
      : 'Dry run FAILED. A reference answer must pass and an untouched repo must fail.',
  );
  process.exit(ok ? 0 : 1);
}

const candidates = await Promise.all(
  agents
    .filter((agent) => !flags.agent || flags.agent.some((name) => name === agent.id || name === agent.command))
    .map(async (agent) => {
      const version = await exec(agent.command, ['--version'], { timeout: 15_000 });
      const status = !version.ok
        ? `${agent.command} is not installed`
        : !process.env[agent.key]
          ? `${agent.key} is not set`
          : 'ready';
      return { ...agent, version: version.stdout.match(/\d+\.\d+\.\d+/)?.[0] ?? 'unknown', status };
    }),
);
console.table(candidates.map(({ id, name, status }) => ({ agent: id, name, status })));
if (candidates.length === 0) {
  console.error('No agent matches. Agent ids and commands are listed in bench/agents.mjs.');
  process.exit(1);
}

const ready = candidates.filter((agent) => agent.status === 'ready');
if (ready.length === 0) {
  console.error('No agent is ready. Install one and put its API key in a .env file in this folder.');
  process.exit(1);
}

// The results file is rewritten after every attempt, so a run that stops early keeps its data.
const file = join(root, 'results', `${stamp}.json`);
const save = (results) => {
  const run = {
    date: new Date().toISOString(),
    system: `${{ Darwin: 'macOS', Windows_NT: 'Windows' }[type()] ?? type()} ${arch()}, Node ${process.versions.node}`,
    attempts: Number(flags.attempts),
    atOnce: Number(flags.parallel),
    tasks: tasks.map(({ id, title }) => ({ id, title })),
    agents: ready.map(({ id, label, name, version }) => ({
      id,
      label,
      name,
      version,
      model: results.find((result) => result.agent === id && result.model)?.model ?? null,
    })),
    results,
  };
  writeFileSync(file, `${JSON.stringify(run, null, 2)}\n`);
};

const results = await runAll(ready.map(real), tasks, Number(flags.attempts), Number(flags.parallel), save);
const spent = results.reduce((sum, result) => sum + (result.costUsd ?? 0), 0);
console.log(`Saved ${file}. Reported cost: $${spent.toFixed(2)}. Raw agent output is in ${logs}.`);
