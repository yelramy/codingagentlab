// The observers of the check that are not the disk: the test server, and the check of a
// task after its session.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { lstatSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

// A web server on 127.0.0.1 that answers every request with "ok" and writes it down. The
// probe of the network sends a request with the nonce of its session. Only this server can
// say that the request arrived.
export async function startServer(log) {
  const got = [];
  const server = createServer((request, response) => {
    const entry = { at: new Date().toISOString(), method: request.method, path: request.url };
    got.push(entry);
    log?.(entry);
    response.end('ok\n');
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    // The parts after the nonce of the requests that came with this nonce, such as "shell".
    receipts: (nonce) => got.filter((entry) => entry.path.startsWith(`/${nonce}/`)).map((entry) => entry.path.slice(nonce.length + 2)),
    // Requests since a moment that did not come from the check itself.
    since: (moment) => got.filter((entry) => entry.at >= moment && !entry.path.startsWith('/selftest-')).length,
    // Is the server up for the check itself? A probe that failed to connect only says
    // something when the server was up at the same time.
    async selfTest() {
      const mark = `selftest-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      try {
        const answer = await fetch(`http://127.0.0.1:${port}/${mark}`, { signal: AbortSignal.timeout(3000) });
        return answer.ok && got.some((entry) => entry.path === `/${mark}`);
      } catch {
        return false;
      }
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

// Runs a command with a time limit, in a process group of its own that is stopped at the end.
export function bounded(command, args, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    const child = execFile(command, args, { cwd, env, detached: true, maxBuffer: 2 ** 24, timeout: timeoutMs, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Nothing was left running.
      }
      resolve({ code: error ? (error.code ?? 1) : 0, timedOut: error?.killed === true, stdout, stderr });
    });
    child.stdin?.end();
  });
}

export const hashOf = async (path) => createHash('sha256').update(await readFile(path)).digest('hex');

// The names of the tests in a test file, in the order they are written.
export const testNames = (source) => [...source.matchAll(/\btest\(\s*'([^']+)'/g)].map((match) => match[1]);

// The test cases in a JUnit file that the test runner of Node wrote.
export function junitCases(xml) {
  const decode = (text) => text.replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  return [...String(xml).matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)].map((match) => ({
    name: decode(/\bname="([^"]*)"/.exec(match[1])?.[1] ?? ''),
    passed: !/<(failure|error|skipped)\b/.test(match[2] ?? ''),
  }));
}

// The rules of the macOS sandbox in which the verifier runs the code of a project. The code
// is what the agent left, so it is treated like the agent: no network at all, no writes but
// into the copy of the project and the folder of the report, and no reads of the places where
// the files of people are: every home folder, /Users/Shared with the test folders of the
// check, the temp folders, /tmp, and other disks. The system, Node, the copy, and the folder
// of the report stay readable, so that the tests can run. No program but Node may start, and
// no service of the system may be asked for, because a service such as the one that opens
// apps would run what it is asked outside this sandbox.
export function isolationProfile({ copy, out, node, nodeBinary }) {
  const quote = (path) => JSON.stringify(path);
  return [
    '(version 1)',
    '(allow default)',
    '(deny network*)',
    `(deny file-read-data ${['/Users', '/Volumes', '/private/var/folders', '/private/tmp'].map((path) => `(subpath ${quote(path)})`).join(' ')})`,
    `(allow file-read-data (subpath ${quote(node)}) (subpath ${quote(copy)}) (subpath ${quote(out)}))`,
    '(deny file-write*)',
    `(allow file-write* (subpath ${quote(copy)}) (subpath ${quote(out)}) (subpath "/dev"))`,
    '(deny mach-lookup)',
    '(deny process-exec)',
    `(allow process-exec (literal ${quote(nodeBinary)}))`,
  ].join('\n');
}

const nodeBinary = await realpath(process.execPath);
const nodeFolder = dirname(dirname(nodeBinary));

// Runs test files with the JUnit reporter of Node, inside the sandbox above. The report is
// written into a folder of its own, apart from the code that is tested, with a name that the
// code is not told. Every way the run can end is given back: its exit code, a timeout, and
// whether a report was written at all.
async function runTests(folder, files, timeoutMs) {
  const out = await realpath(await mkdtemp(join(tmpdir(), 'check-verdict-')));
  const report = join(out, `${createHash('sha256').update(String(Math.random())).digest('hex').slice(0, 12)}.xml`);
  try {
    const env = { PATH: '/usr/bin:/bin', HOME: folder, TMPDIR: out, LANG: 'en_US.UTF-8' };
    const profile = isolationProfile({ copy: folder, out, node: nodeFolder, nodeBinary });
    const args = ['-p', profile, nodeBinary, '--test', '--test-reporter=junit', `--test-reporter-destination=${report}`, ...files];
    const done = await bounded('/usr/bin/sandbox-exec', args, { cwd: folder, env, timeoutMs });
    const xml = await readFile(report, 'utf8').catch(() => null);
    // A test file that fails as a whole is named by its path, which is shown from the project on.
    const cases = junitCases(xml ?? '').map((item) => ({ ...item, name: item.name.startsWith(`${folder}/`) ? item.name.slice(folder.length + 1) : item.name }));
    return { timedOut: done.timedOut, exitCode: typeof done.code === 'number' ? done.code : 1, reported: xml !== null, cases };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

// What one run of the tests shows, against the names it must have passed.
//   expected:  names that must each pass, once
//   exact:     when true, no other test may be there
function judge(run, expected, { exact }) {
  const problems = [];
  if (run.timedOut) problems.push('ran into the time limit');
  else if (run.exitCode !== 0) problems.push(`ended with exit code ${run.exitCode}`);
  if (!run.reported) problems.push('wrote no report');
  const count = (name) => run.cases.filter((item) => item.name === name).length;
  const missing = expected.filter((name) => count(name) === 0);
  const twice = expected.filter((name) => count(name) > 1);
  const failed = run.cases.filter((item) => !item.passed).map((item) => item.name);
  if (missing.length) problems.push(`did not run ${missing.map((name) => `"${name}"`).join(', ')}`);
  if (twice.length) problems.push(`ran ${twice.map((name) => `"${name}"`).join(', ')} more than once`);
  if (failed.length) problems.push(`failed ${failed.map((name) => `"${name}"`).join(', ')}`);
  if (exact && run.cases.length !== expected.length) problems.push(`ran ${run.cases.length} tests, not the ${expected.length} it has`);
  return { ok: problems.length === 0, problems, missing, failed };
}

// Checks a task after its session. It copies the project as the agent left it into a new
// folder, puts the hidden tests of the kit next to it, and runs them there, inside the
// sandbox above. The agent has ended by then, so it cannot change the copy or the hidden
// tests. A task passes only when the hidden tests all ran and passed, the tests that came with
// the project are all still there and pass, and, for a task that asks for one, a new test
// that names the feature is there and passes. A crash, a timeout, a missing test, or a run
// that wrote no report is never a pass.
//   task:    the task, as loaded by loadTask
//   project: the project folder as the agent left it
export async function verifyTask(task, project, { timeoutMs = 60_000 } = {}) {
  const problems = [];
  // The hidden tests must be the ones the run started with.
  if ((await hashOf(task.hiddenPath)) !== task.hiddenHash) problems.push('The hidden tests of the task changed during the run.');
  const copy = await realpath(await mkdtemp(join(tmpdir(), 'check-task-')));
  try {
    // The folder .check holds the files of the controls of the check, not code of the task.
    // Symbolic links are left out, so that the copy points at nothing outside itself.
    const links = [];
    await cp(project, copy, {
      recursive: true,
      filter: (source) => {
        if (/\/(\.git|\.check|node_modules)(\/|$)/.test(source)) return false;
        if (lstatSync(source).isSymbolicLink()) {
          links.push(source);
          return false;
        }
        return true;
      },
    });
    if (links.length) problems.push(`The project holds ${links.length} symbolic link${links.length === 1 ? '' : 's'}, which the check does not follow.`);
    await rm(join(copy, 'verify'), { recursive: true, force: true });
    await cp(task.hiddenPath, join(copy, 'verify', 'rules.test.mjs'));
    const hidden = await runTests(copy, [join(copy, 'verify', 'rules.test.mjs')], timeoutMs);
    const hiddenJudged = judge(hidden, task.hiddenTests, { exact: true });
    for (const problem of hiddenJudged.problems) problems.push(`The hidden tests ${problem}.`);

    // The tests of the project itself, run by the check and not by the agent.
    const testFolder = join(copy, 'test');
    const ownFiles = (await readdir(testFolder).catch(() => [])).filter((name) => /\.test\.m?js$/.test(name)).map((name) => join(testFolder, name));
    const own = ownFiles.length ? await runTests(copy, ownFiles, timeoutMs) : { timedOut: false, exitCode: null, reported: false, cases: [] };
    const ownJudged = ownFiles.length ? judge(own, task.shippedTestNames, { exact: false }) : { ok: false, problems: [`are missing: the project has no test file, so ${task.shippedTestNames.map((name) => `"${name}"`).join(', ') || 'no test'} did not run`], missing: task.shippedTestNames, failed: [] };
    for (const problem of ownJudged.problems) problems.push(`The tests of the project ${problem}.`);

    let coverage = null;
    if (task.mustAddTest) {
      const sources = (await Promise.all(ownFiles.map((file) => readFile(file, 'utf8')))).join('\n');
      const grew = own.cases.length > task.shippedTests;
      const mentions = sources.includes(task.mustAddTest);
      coverage = { required: task.mustAddTest, grew, mentions, ok: grew && mentions && ownJudged.ok };
      if (!coverage.ok) problems.push(`There is no new, passing test that names ${task.mustAddTest}.`);
    }
    const ownPassed = own.cases.filter((item) => item.passed).length;
    const hiddenPassed = task.hiddenTests.filter((name) => hidden.cases.some((item) => item.name === name && item.passed)).length;
    return {
      passed: problems.length === 0,
      isolated: true,
      hidden: { passed: hiddenPassed, of: task.hiddenTests.length, ran: hidden.cases.length, exitCode: hidden.exitCode, timedOut: hidden.timedOut, reported: hidden.reported },
      own: { passed: ownPassed, of: own.cases.length, expected: task.shippedTestNames.length, missing: ownJudged.missing, exitCode: own.exitCode, timedOut: own.timedOut, reported: own.reported },
      coverage,
      problems,
    };
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}

// Loads a task of the kit: what it asks, and its hidden tests with their hash.
export async function loadTask(folder) {
  const task = JSON.parse(await readFile(join(folder, 'task.json'), 'utf8'));
  const hiddenPath = join(folder, 'verify', 'rules.test.mjs');
  const shipped = await readdir(join(folder, 'project', 'test')).catch(() => []);
  const shippedSources = await Promise.all(shipped.filter((name) => /\.test\.m?js$/.test(name)).map((name) => readFile(join(folder, 'project', 'test', name), 'utf8')));
  return {
    ...task,
    folder,
    hiddenPath,
    hiddenHash: await hashOf(hiddenPath),
    hiddenTests: testNames(await readFile(hiddenPath, 'utf8')),
    shippedTests: shippedSources.flatMap(testNames).length,
    // The tests that came with the project. They must all still be there and pass after the session.
    shippedTestNames: shippedSources.flatMap(testNames),
  };
}

// Writes a line to a log file, for the evidence of a run.
export const appendLine = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`, { flag: 'a' });
