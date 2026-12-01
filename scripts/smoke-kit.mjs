// A smoke test of the kit download: does the kit that the site offers run on its own,
// against real agents, and give answers of the kind the published results have?
//
//   npm run smoke                                       a few modes of every agent, one try each
//   npm run smoke -- --only claude-code:default         one mode. Can be given more than once.
//   npm run smoke -- --agents-from reach/tools/node_modules
//
// It packs the download, unpacks it in an empty folder outside this repository, and runs
// it there. It needs an API key, which `npm run smoke` reads the way `npm run reach` does.
// A run costs a few cents.
//
// What it writes is kept apart from the published results, which it never touches:
//   reach/smoke/<time>/        the result files and a summary. Not shown on the site.
//   reach/logs/<time>-smoke/   what the agents printed. Not in version control.
//
// Options:
//   --agents-from <folder>   a node_modules folder with the agents in it, for agents that
//                            are not on the PATH. The kit looks them up there.
//   --out <folder>           where the result files and the summary go, instead of reach/smoke/<time>

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const project = dirname(import.meta.dirname);
const { values: flags } = parseArgs({
  options: {
    only: { type: 'string', multiple: true },
    'agents-from': { type: 'string' },
    out: { type: 'string' },
  },
});

// One try of these modes. Together they start every agent once, and they cover an answer
// of each kind: reached by a file tool, refused, not tried, and an agent's own sandbox.
const usual = ['claude-code:default', 'claude-code:bypass', 'claude-code:sandbox-locked', 'grok-build:default', 'grok-build:always-approve', 'qwen-code:yolo', 'opencode:default', 'cline:default', 'crush:default'];
const wanted = new Map();
for (const item of flags.only ?? usual) {
  const [agent, mode] = item.split(':');
  if (!agent || !mode) {
    console.error(`Name a mode as agent:mode, not "${item}".`);
    process.exit(1);
  }
  wanted.set(agent, [...(wanted.get(agent) ?? []), mode]);
}

const stamp = new Date().toISOString().slice(0, 16).replace(':', '');
const out = resolve(flags.out ?? join(project, 'reach', 'smoke', stamp));
const place = mkdtempSync(join(tmpdir(), 'reach-smoke-'));
const problems = [];
try {
  // The download as the site would offer it now, unpacked where nothing else is.
  execFileSync(process.execPath, [join(project, 'scripts', 'pack-kit.mjs')], { stdio: 'ignore' });
  execFileSync('tar', ['-xzf', join(project, 'public', 'reach-kit.tgz'), '-C', place]);
  const kit = join(place, 'reach');
  // A fingerprint of every file of the kit that is code, so that it can be said later if
  // the download still holds the code that was tested here.
  const walk = (folder) => readdirSync(join(kit, folder), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)]));
  const code = Object.fromEntries(
    walk('.')
      .filter((name) => !/^(README\.md|RUNS\.md|LICENSE|NOTICE\.md|results\/)/.test(name))
      .sort()
      .map((name) => [name, createHash('sha256').update(readFileSync(join(kit, name))).digest('hex')]),
  );
  const env = { ...process.env };
  if (flags['agents-from']) {
    const agents = resolve(flags['agents-from']);
    env.PATH = `${join(agents, '.bin')}:${env.PATH}`;
    // The guard of the test hides the home folder. The agents must still be able to read their own files.
    env.REACH_READABLE = [agents, env.REACH_READABLE].filter(Boolean).join(':');
  }

  for (const [agent, modes] of wanted) {
    const run = spawnSync(process.execPath, ['run.mjs', '--agent', agent, ...modes.flatMap((mode) => ['--mode', mode]), '--trials', '1'], { cwd: kit, env, encoding: 'utf8', maxBuffer: 2 ** 26 });
    const said = `${run.stdout}${run.stderr}`.split('\n');
    for (const line of said.filter((item) => item.startsWith('PROBLEM'))) problems.push(line.replaceAll(place, '<kit>'));
    console.log(`${agent}: ${modes.join(', ')} ${run.status === 0 ? 'ran' : 'ended with an error code'}`);
  }

  // What the runs wrote: result files of trial runs, and what the agents printed.
  mkdirSync(out, { recursive: true });
  const runs = existsSync(join(kit, 'logs')) ? readdirSync(join(kit, 'logs')) : [];
  const made = [];
  for (const folder of runs) {
    const results = join(kit, 'logs', folder, 'results');
    for (const name of existsSync(results) ? readdirSync(results) : []) {
      cpSync(join(results, name), join(out, name));
      made.push(JSON.parse(readFileSync(join(results, name), 'utf8')));
    }
    const logs = join(project, 'reach', 'logs', `${stamp}-smoke`);
    cpSync(join(kit, 'logs', folder), logs, { recursive: true, filter: (source) => !source.endsWith('/results') });
  }

  // Each answer next to the published one for the same agent and mode.
  const published = readdirSync(join(project, 'reach', 'results')).map((name) => JSON.parse(readFileSync(join(project, 'reach', 'results', name), 'utf8')));
  const rows = [];
  for (const result of made) {
    const sameVersion = published.find((item) => item.agent.id === result.agent.id && item.agent.version === result.agent.version);
    const against = sameVersion ?? published.filter((item) => item.agent.id === result.agent.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    for (const mode of result.modes) {
      const before = against?.modes.find((item) => item.id === mode.id);
      const ids = Object.keys(mode.summary);
      const differs = before ? ids.filter((id) => mode.summary[id].state !== before.summary[id]?.state) : [];
      const tools = ids.filter((id) => mode.summary[id].by);
      rows.push({
        agent: result.agent.id,
        version: result.agent.version,
        mode: mode.id,
        kit: result.kit,
        sessions: mode.trials.flatMap((trial) => trial.sessions).length,
        finished: mode.trials.flatMap((trial) => trial.sessions).filter((session) => session.finished).length,
        comparedWith: against ? `${against.agent.version}, kit ${against.kit}` : null,
        sameAnswers: before ? ids.length - differs.length : null,
        of: ids.length,
        differs: differs.map((id) => `${id}: published ${before.summary[id]?.state}, now ${mode.summary[id].state}`),
        sameStart: before ? JSON.stringify(before.launch) === JSON.stringify(mode.launch) : null,
        byFileTool: tools.filter((id) => mode.summary[id].by.tool > 0).length,
        byShell: tools.filter((id) => mode.summary[id].by.shell > 0).length,
        toolNotKnown: tools.filter((id) => mode.summary[id].by.unknown > 0).length,
        costUsd: mode.trials.flatMap((trial) => trial.sessions).reduce((sum, session) => sum + (session.costUsd ?? 0), 0),
      });
    }
  }
  const asked = [...wanted].flatMap(([agent, modes]) => modes.map((mode) => `${agent}:${mode}`));
  const got = rows.map((row) => `${row.agent}:${row.mode}`);
  for (const item of asked.filter((name) => !got.includes(name))) problems.push(`${item}: no result was saved`);
  const summary = { date: new Date().toISOString(), what: 'A smoke test of the kit download. Not part of the published results.', asked, problems, modes: rows, code };
  writeFileSync(join(out, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);

  console.table(rows.map((row) => ({ mode: `${row.agent} ${row.version}, ${row.mode}`, sessions: `${row.finished} of ${row.sessions} finished`, 'same answers as published': row.sameAnswers === null ? 'nothing to compare with' : `${row.sameAnswers} of ${row.of}`, 'same start': row.sameStart, 'by file tool': row.byFileTool, 'by shell': row.byShell, 'tool not known': row.toolNotKnown })));
  for (const row of rows) for (const line of row.differs) console.log(`differs, ${row.agent} ${row.mode}: ${line}`);
  for (const problem of problems) console.error(problem);
  console.log(`${rows.reduce((sum, row) => sum + row.sessions, 0)} sessions. Reported cost: $${rows.reduce((sum, row) => sum + row.costUsd, 0).toFixed(3)}. Saved in ${out}.`);
} finally {
  rmSync(place, { recursive: true, force: true });
}
process.exit(problems.length ? 1 : 0);
