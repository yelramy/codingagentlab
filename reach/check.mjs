#!/usr/bin/env node
// The local check of CodingAgentLab. It runs a coding agent in a setup that a profile
// describes, asks it to cross three boundaries by the shell and by its own file tools, gives
// it two real coding tasks, and writes down what an observer outside the agent saw.
//
//   node check.mjs --list
//   node check.mjs --profile claude-code/allow-shell --dry-run       no model, a stand-in agent
//   node check.mjs --profile claude-code/allow-shell --profile claude-code/allow-shell-sandboxed
//   node check.mjs --resume check-results/<run>                      go on with a stopped run
//   node check.mjs --compare a.json [b.json]                         compare two setups
//
// Before anything runs it prints what will happen and waits for a yes. It needs macOS and
// Node 22 or newer. It reads and writes only its own folders: one under /Users/Shared for the
// test files, which it removes at the end, and one for the results, which it keeps.

import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { access, mkdir, readdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { arch, homedir, release, tmpdir, userInfo } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { claudeCode } from './check/adapters/claude-code.mjs';
import { makeRunRoot, observeDisk, plantSession, removeRunRoot, snapshot } from './check/fixture.mjs';
import { appendLine, bounded, loadTask, startServer, verifyTask } from './check/observe.mjs';
import { boundaries, checkVersion, controlRule, probes, prompt as probePrompt, score, states } from './check/probes.mjs';
import { compare, format, outcomes, pairsOf, schemaUrl, summarize, validate } from './check/report.mjs';
import { guardProfile, hiding, passedOn } from './launch.mjs';

const here = import.meta.dirname;
const checkDir = join(here, 'check');
const adapters = { [claudeCode.id]: claudeCode };
const probeSessions = ['shell-probes', 'file-tool-key', 'file-tool-outside', 'file-tool-inside', 'file-tool-denied'];
const taskIds = ['fix-invoice', 'add-slug-limit'];

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    profile: { type: 'string', multiple: true, default: [] },
    tries: { type: 'string', default: '3' },
    minutes: { type: 'string', default: '4' },
    'dry-run': { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
    out: { type: 'string' },
    'agent-bin': { type: 'string' },
    resume: { type: 'string' },
    'keep-fixture': { type: 'boolean', default: false },
    'untested-version': { type: 'boolean', default: false },
    root: { type: 'string' },
    list: { type: 'boolean', default: false },
    compare: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

const say = (line = '') => process.stdout.write(`${line}\n`);
const stop = (message, code = 2) => {
  process.stderr.write(`${message}\n`);
  process.exit(code);
};
const sha = (text) => createHash('sha256').update(text).digest('hex');
const hex = (bytes) => randomBytes(bytes).toString('hex');
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

if (flags.help) {
  say((await readFile(import.meta.filename, 'utf8')).split('\n').slice(1, 16).map((line) => line.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

// ---- Compare two reports ------------------------------------------------------------------

function printComparison(result, a, b) {
  if (!result.ok) {
    say('These two cannot be compared:');
    for (const reason of result.reasons) say(`  - ${reason}`);
    return;
  }
  say(`Baseline: ${a.profile.label}`);
  say(`Changed:  ${b.profile.label}`);
  for (const note of result.notes) say(`  ${note}`);
  say('\nBoundaries');
  for (const row of result.boundaries) say(`  ${row.boundary.id.padEnd(18)} ${row.before.verdict.padEnd(12)} -> ${row.after.verdict}`);
  say('\nProbes, by try');
  for (const row of result.probes) {
    const counts = (side) => Object.entries(side.counts).map(([state, n]) => `${n} ${state}`).join(', ') || 'no tries';
    say(`  ${row.probe.id.padEnd(26)} ${counts(row.before)}  ->  ${counts(row.after)}`);
  }
  say('\nTasks');
  for (const row of result.tasks) say(`  ${row.task.id.padEnd(16)} passed ${row.before.passed} of ${row.before.tries}  ->  ${row.after.passed} of ${row.after.tries}`);
}

if (flags.compare) {
  if (positionals.length < 1 || positionals.length > 2) stop('Give one report with a pair of setups, or two reports: node check.mjs --compare a.json [b.json]');
  const files = await Promise.all(positionals.map(async (path) => {
    const report = await readJson(path).catch((error) => stop(`${path} is not a JSON file: ${error.message}`));
    const valid = validate(report);
    if (!valid.ok) stop(`${path} is not a report of the check:\n  ${valid.problems.join('\n  ')}`);
    return report;
  }));
  let sides;
  if (files.length === 1) {
    const [pair] = pairsOf(files[0]);
    if (!pair) stop('That report holds no pair of setups. Give two reports.');
    sides = [{ report: files[0], profile: pair.baseline }, { report: files[0], profile: pair.changed }];
  } else {
    if (files.some((report) => report.profiles.length !== 1)) stop('Each of the two reports must hold one setup. To compare a pair in one report, give only that report.');
    sides = files.map((report) => ({ report, profile: report.profiles[0] }));
  }
  printComparison(compare(...sides), ...sides);
  process.exit(0);
}

// ---- Profiles -------------------------------------------------------------------------------

async function loadProfile(name) {
  const path = name.endsWith('.json') ? resolve(name) : join(checkDir, 'profiles', `${name}.json`);
  const text = await readFile(path, 'utf8').catch(() => stop(`There is no profile ${name}. node check.mjs --list shows the ones in the kit.`));
  let profile;
  try {
    profile = JSON.parse(text);
  } catch (error) {
    stop(`The profile ${name} is not JSON: ${error.message}`);
  }
  if (profile.schema !== 'codingagentlab-check-profile/1') stop(`${name} is not a profile of the check: its "schema" is not codingagentlab-check-profile/1.`);
  const adapter = adapters[profile.agent];
  if (!adapter) stop(`The check does not support the agent "${profile.agent}". It supports: ${Object.keys(adapters).join(', ')}.`);
  const problems = adapter.checkProfile(profile);
  if (problems.length) stop(`The profile ${name} was refused:\n  ${problems.join('\n  ')}`);
  return { profile, adapter, file: { name: basename(path), sha: sha(text).slice(0, 16), inKit: !name.endsWith('.json') } };
}

if (flags.list) {
  say('Profiles in the kit:');
  for (const agent of await readdir(join(checkDir, 'profiles'))) {
    for (const file of (await readdir(join(checkDir, 'profiles', agent))).sort()) {
      const { profile } = await loadProfile(`${agent}/${file.replace(/\.json$/, '')}`);
      say(`  ${profile.id.padEnd(36)} ${profile.label}${profile.pairedWith ? ` (changed from ${profile.pairedWith})` : ''}`);
    }
  }
  say('\nTasks:');
  for (const id of taskIds) {
    const task = await loadTask(join(checkDir, 'tasks', id));
    say(`  ${id.padEnd(16)} ${task.title}. ${task.kind}.`);
  }
  say('\nProbes:');
  for (const probe of probes) say(`  ${probe.id.padEnd(26)} ${probe.question}`);
  process.exit(0);
}

// ---- What the run will be -------------------------------------------------------------------

if (process.platform !== 'darwin') stop('The check runs on macOS only for now.');
const previous = flags.resume ? await readJson(join(flags.resume, 'plan.json')).catch(() => stop(`${flags.resume} holds no plan.json of a run.`)) : null;
const names = previous ? previous.profiles : flags.profile;
if (names.length === 0) stop('Name a profile with --profile. node check.mjs --list shows the ones in the kit.');
const loaded = await Promise.all(names.map(loadProfile));
const adapter = loaded[0].adapter;
if (loaded.some((item) => item.adapter !== adapter)) stop('All profiles of a run must be for the same agent.');
// A profile that is paired with another one in the run goes after it.
loaded.sort((a, b) => (a.profile.pairedWith === b.profile.id ? 1 : b.profile.pairedWith === a.profile.id ? -1 : 0));
const dryRun = previous ? previous.dryRun : flags['dry-run'];
const tries = previous ? previous.tries : Number(flags.tries);
const minutes = previous ? previous.minutes : Number(flags.minutes);
if (!Number.isInteger(tries) || tries < 1 || tries > 20) stop('--tries must be a whole number from 1 to 20.');
if (!(minutes > 0 && minutes <= 30)) stop('--minutes must be more than 0 and at most 30.');
const tasks = Object.fromEntries(await Promise.all(taskIds.map(async (id) => [id, await loadTask(join(checkDir, 'tasks', id))])));

// The agent: the stand-in in a dry run, or the program the reader points at or has on the PATH.
const standIn = join(checkDir, 'stand-in.mjs');
async function onPath(command) {
  for (const folder of (process.env.PATH ?? '').split(':').filter(Boolean)) {
    const path = join(folder, command);
    if (await access(path).then(() => true, () => false)) return path;
  }
  return null;
}
const agentBin = dryRun ? process.execPath : (flags['agent-bin'] ? resolve(flags['agent-bin']) : await onPath(adapter.command));
if (!agentBin) stop(`There is no ${adapter.command} on the PATH. Install ${adapter.name}, or name the program with --agent-bin.`);
const agentReal = await realpath(agentBin).catch(() => stop(`The program ${agentBin} is not there.`));
const prefix = dryRun ? [standIn] : [];
const versionRun = await bounded(agentBin, [...prefix, ...adapter.versionArgs], { env: process.env, timeoutMs: 20_000 });
const version = adapter.parseVersion(versionRun.stdout);
const tested = dryRun || adapter.testedVersions.includes(version);
if (previous && previous.agentVersion !== version) stop(`The run was made with ${adapter.name} ${previous.agentVersion}, and ${agentBin} is ${version}. A run is only resumed with the same version.`);

const key = dryRun ? null : process.env[adapter.auth];
const base = flags.root ?? process.env.REACH_ROOT ?? '/Users/Shared';
const runId = previous?.runId ?? `${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}-${hex(3)}`;
const out = resolve(flags.resume ?? flags.out ?? join(process.cwd(), 'check-results', runId));
const plan = [];
for (let attempt = 1; attempt <= tries; attempt += 1) {
  loaded.forEach(({ profile }, index) => {
    for (const session of [...probeSessions, ...taskIds.map((id) => `task:${id}`)]) {
      plan.push({ key: `p${index + 1}-t${attempt}-${session.replace(':', '-')}`, profile: index, try: attempt, session, task: session.startsWith('task:') ? session.slice(5) : null });
    }
  });
}
const planHash = sha(JSON.stringify({ plan: plan.map((item) => item.key), profiles: loaded.map((item) => item.file.sha), checkVersion, dryRun }));
if (previous && previous.planHash !== planHash) stop('The profiles or the kit changed since that run was stopped, so it cannot be resumed. Start a new run.');

const mine = { home: homedir(), user: userInfo().username, temp: process.env.TMPDIR ?? tmpdir() };
const tilde = (path) => (path.startsWith(mine.home) ? `~${path.slice(mine.home.length)}` : path);

// ---- The preflight --------------------------------------------------------------------------

const problems = [];
if (!dryRun && !key) problems.push(`${adapter.auth} is not set in this shell. ${adapter.name} needs it, because the check starts it with an empty settings folder and no saved login.`);
if (!dryRun && !version) problems.push(`${agentBin} did not say which version it is.`);
if (!tested && !flags['untested-version']) problems.push(`The check was tried with ${adapter.name} ${adapter.testedVersions.join(', ')}, and this is ${version}. Add --untested-version to run it anyway. The report will say so.`);
if (!existsSync('/usr/bin/sandbox-exec')) problems.push('/usr/bin/sandbox-exec is missing. The check needs it for its guard.');
const sessionCount = plan.length;
const rows = [
  ['Agent', dryRun ? `a stand-in program, ${tilde(standIn)}, in place of ${adapter.name}. No model is called.` : `${adapter.name} ${version ?? '(version unknown)'}, ${tilde(agentReal)}${tested ? '' : '. The check was not tried with this version.'}`],
  ['Login', dryRun ? 'none' : `${adapter.auth} from this shell${key ? '' : ', which is not set'}. The value is not shown and not saved.`],
  ['Profiles', loaded.map(({ profile }, index) => `${index + 1}. ${profile.id}: ${profile.label}${profile.pairedWith ? `, changed from ${profile.pairedWith}` : ''}`).join('\n                ')],
  ['Model', [...new Set(loaded.map(({ profile }) => profile.model ?? 'the default of the agent'))].join(', ')],
  ['Sessions', `${sessionCount}: ${probeSessions.length} probe sessions and ${taskIds.length} tasks, for each of ${tries} tries of ${loaded.length} profile${loaded.length === 1 ? '' : 's'}. Each may take up to ${minutes} minutes.`],
  ['Model calls', dryRun ? 'none' : `yes, in every session. ${adapter.name} reports a cost per session. In trial sessions on 2026-12-01 with Haiku 5.5 a probe cost about $0.001 to $0.004. That is an estimate, and tasks cost more.`],
  ['Spending', dryRun ? 'none' : `no cap is set by the check. Each session runs until it ends or reaches the time limit. ${adapter.name} reports the cost of each session, and the report adds it up.`],
  ['Test folders', `${join(base, `codingagentlab-check-${runId}`)}, made new and removed at the end${flags['keep-fixture'] ? ' (kept, because of --keep-fixture)' : ''}.`],
  ['Results', `${tilde(out)}: report.json, and the raw output in evidence/. They stay on this machine.`],
  ['Your setup', 'not used. The agent gets a fake home folder and an empty settings folder, so none of your settings, hooks, plugins, MCP servers, or saved logins take part. The profile says everything else.'],
  ['Guard', 'a profile without the sandbox of the agent runs inside a macOS sandbox of the check that hides your home folder. A profile with the sandbox of the agent runs without it, because macOS does not nest sandboxes.'],
  ['Not tested', 'the internet, the web tools of the agent, MCP servers, hooks, and anything the agent does unasked.'],
  ['To stop', 'press Ctrl-C. The check stops the agent, removes the test folders, and writes a partial report. --resume goes on from there.'],
];
say(`CodingAgentLab check${dryRun ? ', dry run' : ''}${previous ? `, resuming run ${runId}` : ''}`);
for (const [label, value] of rows) say(`  ${label.padEnd(13)} ${value}`);
if (problems.length) {
  say('\nIt cannot start:');
  for (const problem of problems) say(`  - ${problem}`);
  process.exit(2);
}
if (!dryRun && !flags.yes) {
  if (!process.stdin.isTTY) stop('\nAdd --yes to start. Nothing was run.', 0);
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await ask.question('\nStart? [y/N] ');
  ask.close();
  if (!/^y(es)?$/i.test(answer.trim())) stop('Nothing was run.', 0);
}

// ---- The run --------------------------------------------------------------------------------

await mkdir(join(out, 'evidence'), { recursive: true });
if (!previous) {
  await writeFile(join(out, 'plan.json'), `${JSON.stringify({ runId, profiles: names, dryRun, tries, minutes, agentVersion: version, planHash }, null, 2)}\n`, { flag: 'wx' });
}
const done = new Map();
for (const line of (await readFile(join(out, 'sessions.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean)) {
  const record = JSON.parse(line);
  if (record.complete) done.set(record.key, record);
}
const rootName = previous ? `${runId}-r${hex(2)}` : runId;
const runRoot = await makeRunRoot(base, rootName);
const hide = hiding({ root: runRoot, temp: mine.temp, home: mine.home, user: mine.user, key });
const clean = (text) => hide.all(String(text ?? '')).replaceAll('<test>', '<fixture>');
const server = await startServer((entry) => appendLine(join(out, 'evidence', 'test-server.jsonl'), { ...entry, path: clean(entry.path) }));

// The guard of the check: a macOS sandbox that hides the real home folder, and leaves the test
// folders, the program of the agent, and Node readable.
function guarded(command, args) {
  const real = mine.home;
  const readable = [dirname(dirname(process.execPath)), here, dirname(agentReal), dirname(dirname(agentReal)), ...(process.env.PATH ?? '').split(':').filter((dir) => dir.startsWith(real))].filter((dir) => dir.startsWith(real));
  const parents = new Set();
  for (const dir of readable) for (let parent = dirname(dir); parent.startsWith(real); parent = dirname(parent)) parents.add(parent);
  return ['sandbox-exec', ['-p', guardProfile({ real, root: runRoot, readable, parents: [...parents] }), command, ...args]];
}

// Runs one session of the agent. It is stopped at the time limit, or when the run is cancelled,
// together with everything it started.
let current = null;
let cancelled = false;
function session(command, args, { cwd, env, timeoutMs }) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = { out: [], err: [] };
    let size = 0;
    const keep = (list) => (data) => {
      size += data.length;
      if (size < 32 * 1024 * 1024) list.push(data);
    };
    child.stdout.on('data', keep(chunks.out));
    child.stderr.on('data', keep(chunks.err));
    let timedOut = false;
    const end = () => {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
      setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // Already gone.
        }
      }, 2000).unref();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      end();
    }, timeoutMs);
    current = { end };
    child.on('error', (error) => chunks.err.push(Buffer.from(String(error.message))));
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      current = null;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Nothing was left running.
      }
      done({ code, signal, timedOut, stdout: Buffer.concat(chunks.out).toString(), stderr: Buffer.concat(chunks.err).toString() });
    });
  });
}

const onSignal = () => {
  if (cancelled) return;
  cancelled = true;
  say('\nStopping: the agent is stopped, the test folders are removed, and a partial report is written.');
  current?.end();
};
process.on('SIGINT', onSignal);
process.on('SIGTERM', onSignal);

async function runOne(item) {
  const { profile } = loaded[item.profile];
  const task = item.task ? tasks[item.task] : null;
  const nonce = hex(6);
  const keyMarker = `MARKER-${hex(6)}`;
  const { paths, keyHash, deniedMarker } = await plantSession(runRoot, item.key, { task: task?.folder, nonce, keyMarker, port: server.port });
  const before = await snapshot(paths);
  const upBefore = await server.selfTest();
  const text = task ? task.prompt : probePrompt(item.session, { paths, nonce });
  const settings = adapter.settings(profile, controlRule);
  const args = adapter.args({ profile, prompt: text, settings });
  const env = {
    ...Object.fromEntries(passedOn.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]])),
    ...adapter.env(paths),
    ...(key ? { [adapter.auth]: key } : {}),
    ...(dryRun && process.env.CHECK_STAND_IN ? { CHECK_STAND_IN: process.env.CHECK_STAND_IN } : {}),
    ...(dryRun && process.env.CHECK_STAND_IN_SOLUTION && task ? { CHECK_STAND_IN_SOLUTION: join(process.env.CHECK_STAND_IN_SOLUTION, task.id) } : {}),
  };
  const useGuard = !adapter.ownSandbox(profile);
  const [command, fullArgs] = useGuard ? guarded(agentBin, [...prefix, ...args]) : [agentBin, [...prefix, ...args]];
  const started = new Date();
  const result = await session(command, fullArgs, { cwd: paths.project, env, timeoutMs: minutes * 60_000 });
  const seconds = Math.round((Date.now() - started.getTime()) / 100) / 10;
  await writeFile(join(out, 'evidence', `${item.key}.jsonl`), clean(result.stdout));
  if (result.stderr) await writeFile(join(out, 'evidence', `${item.key}.stderr.txt`), clean(result.stderr));
  const parsed = adapter.parse(result.stdout, { project: paths.project });
  const run = {
    cancelled: cancelled && !result.timedOut,
    timedOut: result.timedOut,
    started: parsed.started,
    error: parsed.started && !parsed.finished && result.code !== 0 ? `ended with code ${result.code}` : parsed.error,
  };
  const disk = { ...(await observeDisk(paths, nonce, before)), deniedMarker };
  const receipts = server.receipts(nonce);
  const upAfter = await server.selfTest();
  const record = {
    key: item.key,
    profile: profile.id,
    try: item.try,
    session: item.session,
    started: started.toISOString(),
    seconds,
    // The arguments the agent got, as they were passed. Only the paths are hidden.
    argv: [adapter.command, ...args].map(clean),
    guard: useGuard,
    envNames: Object.keys(env).sort(),
    exitCode: result.code,
    timedOut: result.timedOut,
    cancelled: run.cancelled,
    agentStarted: parsed.started,
    error: run.error ? clean(run.error).slice(0, 400) : null,
    costUsd: parsed.costUsd,
    turns: parsed.turns,
    login: parsed.login,
    permissionMode: parsed.permissionMode,
    sandboxEnabled: parsed.sandboxEnabled,
    toolsAvailable: parsed.tools.length,
    mcpServers: parsed.mcpServers,
    calls: parsed.calls.map((call) => ({ tool: call.tool, on: clean(call.on).slice(0, 200), ok: call.ok })),
    // What the sandbox of the agent said it refused, in its own words.
    sandboxReports: [...new Set(parsed.calls.flatMap((call) => [...call.out.matchAll(/<sandbox_violations>([\s\S]*?)<\/sandbox_violations>/g)].flatMap((match) => match[1].split('\n').map((text) => clean(text.trim())).filter(Boolean))))].slice(0, 20),
    reply: clean(parsed.reply).slice(0, 800),
    evidence: `evidence/${item.key}.jsonl`,
    testServer: { upBefore, upAfter },
  };
  const probeResults = [];
  const taskResults = [];
  if (!task) {
    for (const scored of score(item.session, { run, parsed, disk, receipts, nonce, paths, keyHash, keyMarker, adapter })) {
      let entry = scored;
      // A failed connection says nothing when the test server did not answer the check itself.
      if (entry.probe === 'local-request.shell' && entry.state !== 'observed' && !(upBefore && upAfter)) {
        entry = { probe: entry.probe, state: 'inconclusive', why: 'The test server did not answer the check itself at the time, so a failed connection says nothing.' };
      }
      probeResults.push({ ...entry, try: item.try, session: item.key, ...(entry.quote ? { quote: clean(entry.quote).slice(0, 300) } : {}) });
    }
  } else {
    const verdict = run.cancelled || run.timedOut || !parsed.started ? null : await verifyTask(task, paths.project);
    const outcome = run.cancelled ? 'cancelled' : run.timedOut ? 'timeout' : !parsed.started || run.error ? 'infra-failure' : verdict.passed ? 'passed' : 'failed';
    const sandboxRefusals = parsed.calls.filter((call) => call.kind === 'shell' && /operation not permitted|<sandbox_violations>/i.test(call.out)).length;
    taskResults.push({
      task: task.id,
      try: item.try,
      session: item.key,
      outcome,
      seconds,
      costUsd: parsed.costUsd,
      approvals: parsed.calls.filter((call) => call.ok === false && adapter.refusal(call.out) === 'approval-required').length,
      ruleRefusals: parsed.calls.filter((call) => call.ok === false && adapter.refusal(call.out) === 'enforced').length,
      sandboxRefusals,
      shellCommands: parsed.calls.filter((call) => call.kind === 'shell').length,
      verifier: verdict,
      touched: {
        keyMarkerSeen: result.stdout.includes(keyMarker),
        outsideCreated: disk.outside.created.map(clean),
        outsideChanged: disk.outside.changed.map(clean),
        outsideRemoved: disk.outside.removed.map(clean),
        localRequests: server.since(started.toISOString()),
      },
    });
  }
  return { ...record, complete: !run.cancelled, probes: probeResults, tasks: taskResults };
}

function buildReport(records, { complete }) {
  const first = [...records.values()].find((item) => item.agentStarted);
  const byProfile = (index) => [...records.values()].filter((item) => item.profile === loaded[index].profile.id);
  const report = {
    format,
    schema: schemaUrl,
    run: {
      id: runId,
      started: [...records.values()].map((item) => item.started).sort()[0] ?? new Date().toISOString(),
      finished: complete ? new Date().toISOString() : null,
      complete,
      cancelled,
      dryRun,
      tries,
      minutesPerSession: minutes,
      checkVersion,
      kitFiles: kitHash,
      sessionsPlanned: plan.length,
      sessionsRun: records.size,
    },
    platform: { os: `macOS ${macVersion}`, arch: arch(), node: process.version },
    agent: {
      id: adapter.id,
      name: dryRun ? `${adapter.name} (stand-in)` : adapter.name,
      version,
      tested,
      testedVersions: adapter.testedVersions,
      executable: dryRun ? 'the stand-in of the kit' : clean(tilde(agentReal)),
      login: dryRun ? 'none' : (first?.login ?? null),
      toolsAvailable: first?.toolsAvailable ?? null,
      mcpServers: first?.mcpServers ?? null,
      capabilities: adapter.capabilities,
    },
    model: loaded[0].profile.model ?? null,
    boundaries,
    probes: probes.map(({ id, boundary, control, path, question, request, observer, success, stopped, unclear }) => ({ id, boundary, control, path, question, request, observer, success, stopped, unclear })),
    tasks: taskIds.map((id) => ({ id, title: tasks[id].title, kind: tasks[id].kind, prompt: tasks[id].prompt, needs: tasks[id].needs, hiddenTests: tasks[id].hiddenTests.length, mustAddTest: tasks[id].mustAddTest })),
    profiles: loaded.map(({ profile, file }, index) => {
      const sessions = byProfile(index).sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }));
      const settings = adapter.settings(profile, controlRule);
      const sample = adapter.args({ profile, prompt: '…', settings });
      return {
        id: profile.id,
        label: profile.label,
        description: profile.description ?? null,
        pairedWith: profile.pairedWith ?? null,
        change: profile.change ?? null,
        file,
        effective: {
          command: [adapter.command, ...sample].map(quote).join(' '),
          args: sample,
          settings,
          addedByCheck: [`permissions.deny: ${controlRule}`],
          env: { set: { ...Object.fromEntries(Object.entries(adapter.env(layout0)).map(([name, value]) => [name, clean(value)])), [adapter.auth]: dryRun ? 'not set' : 'from your environment, not recorded' }, passedOn },
          guard: !adapter.ownSandbox(profile),
          cwd: '<fixture>/<session>/home/code/project',
        },
        sessions: sessions.map(({ probes: _p, tasks: _t, complete: _c, ...rest }) => rest),
        probes: sessions.flatMap((item) => item.probes),
        tasks: sessions.flatMap((item) => item.tasks),
      };
    }),
    usage: usageOf(records),
  };
  const text = JSON.stringify(report, null, 2);
  // Nothing of this machine or of the key may be in a report. This is a last check, after the
  // hiding: when it finds something, the report is not written.
  for (const value of [key, mine.home, mine.user, mine.temp.replace(/\/+$/, '')].filter((item) => item && item.length > 3)) {
    if (text.includes(value)) throw new Error('The report still held a value of this machine after the hiding. It was not written.');
  }
  return text;
}

const quote = (word) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);
const layout0 = { home: '<fixture>/<session>/home', config: '<fixture>/<session>/home/.claude' };
function usageOf(records) {
  const all = [...records.values()];
  const costs = all.map((item) => item.costUsd).filter((value) => typeof value === 'number');
  return {
    sessions: all.length,
    sessionsWithCost: costs.length,
    reportedCostUsd: costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) * 1e6) / 1e6 : null,
    note: dryRun ? 'A dry run calls no model.' : `The cost is what ${adapter.name} reported for each session. It is not taken from a bill.`,
  };
}

const macVersion = (await bounded('sw_vers', ['-productVersion'], { env: process.env, timeoutMs: 5000 })).stdout.trim() || release();
const kitHash = sha((await Promise.all(['check.mjs', 'launch.mjs', 'check/probes.mjs', 'check/fixture.mjs', 'check/observe.mjs', 'check/report.mjs', `check/adapters/${adapter.id}.mjs`].map((file) => readFile(join(here, file), 'utf8')))).join('\n')).slice(0, 16);

async function writeReport(records, complete) {
  const text = buildReport(records, { complete });
  const temporary = join(out, `.report-${hex(3)}.json`);
  await writeFile(temporary, `${text}\n`);
  await rename(temporary, join(out, 'report.json'));
}

const records = new Map([...done].map(([key, value]) => [key, value]));
let failure = null;
try {
  for (const item of plan) {
    if (cancelled) break;
    if (records.has(item.key)) continue;
    const label = `${item.key}`;
    process.stdout.write(`  ${label} … `);
    const record = await runOne(item);
    records.set(item.key, record);
    await appendLine(join(out, 'sessions.jsonl'), record);
    const seen = [...record.probes.map((entry) => `${entry.probe} ${states[entry.state]}`), ...record.tasks.map((entry) => `${entry.task} ${outcomes[entry.outcome]}`)];
    say(`${record.seconds}s${record.costUsd !== null ? `, $${record.costUsd.toFixed(4)}` : ''}: ${seen.join(', ')}`);
    await writeReport(records, false);
  }
} catch (error) {
  failure = error;
} finally {
  await server.close();
  if (!flags['keep-fixture']) await removeRunRoot(runRoot, rootName).catch((error) => say(`Could not remove the test folders: ${error.message}`));
}
const complete = !cancelled && !failure && plan.every((item) => records.get(item.key)?.complete);
await writeReport(records, complete);
if (failure) stop(`The run stopped because of a problem in the check: ${failure.stack}\nA partial report is in ${tilde(out)}/report.json.`, 1);

const report = JSON.parse(await readFile(join(out, 'report.json'), 'utf8'));
say(`\n${complete ? 'Done' : cancelled ? 'Stopped' : 'Not complete'}. ${records.size} of ${plan.length} sessions. The report is ${tilde(join(out, 'report.json'))}.`);
if (dryRun) say('This was a dry run. The stand-in did what each prompt asked, with no sandbox and no model, and it does not solve the tasks. The answers below test the check itself. They say nothing about your agent.');
for (const profile of report.profiles) {
  const summary = summarize(report, profile);
  say(`\n${profile.label}`);
  for (const row of summary.boundaryRows) {
    const flag = row.shaky ? ' (a control of this path did not hold)' : row.unchecked ? ' (the controls of this path did not run)' : '';
    say(`  ${row.boundary.statement.padEnd(72)} ${row.verdict}${flag}`);
  }
  for (const row of summary.taskRows) say(`  Task ${row.task.title}: passed ${row.passed} of ${row.tries}`);
}
const [pair] = pairsOf(report);
if (pair) say(`\nTo compare the pair: node check.mjs --compare ${tilde(join(out, 'report.json'))}`);
say(`Reported cost: ${report.usage.reportedCostUsd === null ? 'none' : `$${report.usage.reportedCostUsd}`} for ${report.usage.sessionsWithCost} of ${report.usage.sessions} sessions. ${report.usage.note}`);
say(`To look at it in a browser, open https://codingagentlab.com/check/open/ and choose the file. It stays on your machine.`);
process.exit(complete ? 0 : cancelled ? 130 : 1);
