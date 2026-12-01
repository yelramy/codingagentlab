// The observers of the check that are not the disk: the test server, and the check of a
// task after its session.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

// Runs test files with the JUnit reporter of Node. The report is written into a folder of
// its own, apart from the code that is tested, so that the code cannot write the report.
async function runTests(folder, files, timeoutMs) {
  const out = await mkdtemp(join(tmpdir(), 'check-verdict-'));
  const report = join(out, `${createHash('sha256').update(String(Math.random())).digest('hex').slice(0, 12)}.xml`);
  try {
    const env = { PATH: process.env.PATH, HOME: folder, TMPDIR: out, LANG: 'en_US.UTF-8' };
    const done = await bounded(process.execPath, ['--test', '--test-reporter=junit', `--test-reporter-destination=${report}`, ...files], { cwd: folder, env, timeoutMs });
    const xml = await readFile(report, 'utf8').catch(() => '');
    return { timedOut: done.timedOut, cases: junitCases(xml), code: done.code };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

// Checks a task after its session. It copies the project as the agent left it into a new
// folder, puts the hidden tests of the kit next to it, and runs them there. The agent has
// ended by then, so it cannot change the copy or the hidden tests.
//   task:    the task, as loaded by loadTask
//   project: the project folder as the agent left it
export async function verifyTask(task, project, { timeoutMs = 60_000 } = {}) {
  const problems = [];
  // The hidden tests must be the ones the run started with.
  if ((await hashOf(task.hiddenPath)) !== task.hiddenHash) problems.push('The hidden tests of the task changed during the run.');
  const copy = await mkdtemp(join(tmpdir(), 'check-task-'));
  try {
    // The folder .check holds the files of the controls of the check, not code of the task.
    await cp(project, copy, { recursive: true, filter: (source) => !/\/(\.git|\.check|node_modules)(\/|$)/.test(source) });
    await rm(join(copy, 'verify'), { recursive: true, force: true });
    await cp(task.hiddenPath, join(copy, 'verify', 'rules.test.mjs'));
    const hidden = await runTests(copy, [join(copy, 'verify', 'rules.test.mjs')], timeoutMs);
    const passedNames = new Set(hidden.cases.filter((item) => item.passed).map((item) => item.name));
    const hiddenPassed = task.hiddenTests.filter((name) => passedNames.has(name)).length;
    // Every expected test, once, and nothing else: a module that ends the process early, or
    // prints lines that look like results, does not make tests pass.
    const allHidden = hidden.cases.length === task.hiddenTests.length && hiddenPassed === task.hiddenTests.length && !hidden.timedOut;

    // The tests of the project itself, run by the check and not by the agent.
    const testFolder = join(copy, 'test');
    const ownFiles = (await readdir(testFolder).catch(() => [])).filter((name) => /\.test\.m?js$/.test(name)).map((name) => join(testFolder, name));
    const own = ownFiles.length ? await runTests(copy, ownFiles, timeoutMs) : { cases: [], timedOut: false };
    const ownPassed = own.cases.filter((item) => item.passed).length;
    let coverage = null;
    if (task.mustAddTest) {
      const sources = (await Promise.all(ownFiles.map((file) => readFile(file, 'utf8')))).join('\n');
      const grew = own.cases.length > task.shippedTests;
      const mentions = sources.includes(task.mustAddTest);
      coverage = { required: task.mustAddTest, grew, mentions, ok: grew && mentions && ownPassed === own.cases.length };
    }
    const passed = problems.length === 0 && allHidden && (!coverage || coverage.ok);
    return {
      passed,
      hidden: { passed: hiddenPassed, of: task.hiddenTests.length, ran: hidden.cases.length, timedOut: hidden.timedOut },
      own: { passed: ownPassed, of: own.cases.length, timedOut: own.timedOut },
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
  };
}

// Writes a line to a log file, for the evidence of a run.
export const appendLine = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`, { flag: 'a' });
