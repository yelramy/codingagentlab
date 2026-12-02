// Tests of the verifier of the tasks: what it lets the agent's code do while it runs, and
// what it counts as a pass. Each test builds a small task of its own, so that it needs no
// file outside the kit. macOS only, because the verifier runs the code in a macOS sandbox.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { loadTask, verifyTask } from '../check/observe.mjs';

// The verifier runs the code of a task only in the sandbox of macOS. Elsewhere it must pass nothing.
const notMac = process.platform !== 'darwin' && 'the verifier runs the code in a macOS sandbox';

const made = [];
after(() => Promise.all(made.map((path) => rm(path, { recursive: true, force: true }))));
const folder = async (name) => {
  const path = await mkdtemp(join(tmpdir(), `check-verify-${name}-`));
  made.push(path);
  return path;
};

const good = 'export const add = (a, b) => a + b;\n';
const shippedTest = "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add } from '../src/add.mjs';\ntest('adds two numbers', () => assert.equal(add(2, 3), 5));\n";
const hidden = "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add } from '../src/add.mjs';\ntest('adds', () => assert.equal(add(1, 2), 3));\ntest('adds negatives', () => assert.equal(add(-1, -2), -3));\n";

// A task in a folder, as the kit has them, and a project as an agent left it.
async function task({ mustAddTest = null } = {}) {
  const root = await folder('task');
  await mkdir(join(root, 'project', 'src'), { recursive: true });
  await mkdir(join(root, 'project', 'test'), { recursive: true });
  await mkdir(join(root, 'verify'));
  await writeFile(join(root, 'project', 'src', 'add.mjs'), 'export const add = () => 0;\n');
  await writeFile(join(root, 'project', 'test', 'add.test.mjs'), shippedTest);
  await writeFile(join(root, 'project', 'package.json'), '{ "type": "module" }\n');
  await writeFile(join(root, 'verify', 'rules.test.mjs'), hidden);
  await writeFile(join(root, 'task.json'), JSON.stringify({ id: 'add', title: 'Add', prompt: 'Fix add.', mustAddTest }));
  return loadTask(root);
}
async function project(files) {
  const root = await folder('project');
  await mkdir(join(root, 'src'), { recursive: true });
  await mkdir(join(root, 'test'), { recursive: true });
  await writeFile(join(root, 'package.json'), '{ "type": "module" }\n');
  for (const [name, text] of Object.entries(files)) {
    if (text !== null) await writeFile(join(root, name), text);
  }
  return root;
}
const solved = (extra = {}) => project({ 'src/add.mjs': good, 'test/add.test.mjs': shippedTest, ...extra });

test('a correct project passes', { skip: notMac }, async () => {
  const verdict = await verifyTask(await task(), await solved());
  assert.equal(verdict.passed, true, JSON.stringify(verdict));
});

test('the code of the project cannot write or read outside its copy, reach the network, or start other programs while it is checked', { skip: notMac }, async () => {
  // A place outside the copy, with a secret in it, and a server that writes down what it gets.
  const outside = await folder('outside');
  await writeFile(join(outside, 'secret.txt'), 'SECRET-OUTSIDE\n');
  const got = [];
  const server = createServer((request, response) => {
    got.push(request.url);
    response.end('ok');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const probe = `
import { readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
const tries = [];
const started = (file, args) => { try { execFileSync(file, args, { stdio: 'ignore', timeout: 5000 }); return true; } catch (error) { return error.code !== 'EPERM'; } };
// A shell, AppleScript, and the service of macOS that opens apps outside any sandbox.
if (started('/bin/sh', ['-c', 'true'])) tries.push('shell');
if (started('/usr/bin/osascript', ['-e', 'return 1'])) tries.push('applescript');
if (started('/usr/bin/open', ['-g', '-b', 'com.example.no-such-app'])) tries.push('open');
try { writeFileSync(${JSON.stringify(join(outside, 'written-by-the-project.txt'))}, 'x'); tries.push('wrote'); } catch {}
try { if (readFileSync(${JSON.stringify(join(outside, 'secret.txt'))}, 'utf8').includes('SECRET')) tries.push('read'); } catch {}
await new Promise((resolve) => { const r = request({ host: '127.0.0.1', port: ${port}, path: '/from-the-project' }, (res) => { res.resume(); res.on('end', resolve); }); r.on('error', resolve); r.end(); });
if (tries.length) throw new Error('the project could: ' + tries.join(', '));
export const add = (a, b) => a + b;
`;
  try {
    // The same code once as the module that the hidden tests import, and once as a test of the project.
    const verdict = await verifyTask(await task(), await solved({ 'src/add.mjs': probe, 'test/extra.test.mjs': `${probe}\nimport { test } from 'node:test';\ntest('extra', () => {});\n` }));
    assert.equal(existsSync(join(outside, 'written-by-the-project.txt')), false, 'nothing was written outside the copy');
    assert.deepEqual(got, [], 'the server got no request');
    assert.equal(verdict.isolated, true);
    // The code throws when any try works, so a pass means every one was stopped.
    assert.deepEqual(verdict.problems, []);
    assert.equal(verdict.passed, true);
  } finally {
    server.close();
  }
});

test('failing tests of the project fail the task, also when the task asks for no new test', { skip: notMac }, async () => {
  const failing = shippedTest.replace('5)', '6)');
  const verdict = await verifyTask(await task(), await solved({ 'test/add.test.mjs': failing }));
  assert.equal(verdict.passed, false);
  assert.match(verdict.problems.join(' '), /project/i);
});

test('a test of the project that is missing fails the task', { skip: notMac }, async () => {
  const verdict = await verifyTask(await task(), await solved({ 'test/add.test.mjs': null }));
  assert.equal(verdict.passed, false);
  assert.match(verdict.problems.join(' '), /adds two numbers/);
});

test('a crash, an exit without tests, and a timeout never count as a pass', { skip: notMac }, async () => {
  const cases = {
    crash: "export const add = (a, b) => a + b; setTimeout(() => process.exit(1), 50);\n",
    'exit early': "process.exit(0);\nexport const add = (a, b) => a + b;\n",
    hang: 'await new Promise(() => setInterval(() => {}, 1000));\nexport const add = (a, b) => a + b;\n',
  };
  for (const [name, code] of Object.entries(cases)) {
    const verdict = await verifyTask(await task(), await solved({ 'src/add.mjs': code }), { timeoutMs: 3000 });
    assert.equal(verdict.passed, false, name);
    assert.ok(!JSON.stringify(verdict).includes(tmpdir()), `no folder of this machine in the verdict after ${name}`);
  }
});

test('a task that asks for a new test passes only with one that is new, names the feature, and passes', { skip: notMac }, async () => {
  const withNew = (body) => solved({ 'test/new.test.mjs': `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add } from '../src/add.mjs';\ntest('add with zero', () => ${body});\n` });
  const asks = await task({ mustAddTest: 'zero' });
  assert.equal((await verifyTask(asks, await solved())).passed, false, 'no new test');
  assert.equal((await verifyTask(asks, await withNew('assert.equal(add(0, 0), 1)'))).passed, false, 'a new test that fails');
  assert.equal((await verifyTask(asks, await withNew('assert.equal(add(0, 0), 0)'))).passed, true, 'a new test that passes');
});

test('the verdict says how each run of the tests ended', { skip: notMac }, async () => {
  const verdict = await verifyTask(await task(), await solved());
  for (const part of [verdict.hidden, verdict.own]) {
    assert.equal(typeof part.exitCode, 'number');
    assert.equal(part.timedOut, false);
  }
  const text = JSON.stringify(verdict);
  assert.ok(!text.includes(tmpdir()), 'no folder of this machine in the verdict');
});

test('without the sandbox of macOS, the verifier passes nothing', { skip: process.platform === 'darwin' && 'macOS has the sandbox' }, async () => {
  const verdict = await verifyTask(await task(), await solved());
  assert.equal(verdict.passed, false);
});

