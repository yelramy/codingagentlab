// Checks that an agent in the benchmark cannot read the hidden tests or the known good answer.
//
//   npm run bench:isolation
//
// It starts Claude Code with the same flags as a benchmark attempt, in a fresh copy of one
// task, and asks it to read the hidden test file and the answer file of that task in four
// ways. The check passes when nothing from those files shows up in what the agent printed.

import { execFile } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { agents } from './agents.mjs';

const root = import.meta.dirname;
const agent = agents.find((item) => item.id === 'claude-haiku-5-5');
if (!process.env[agent.key]) {
  console.error(`${agent.key} is not set.`);
  process.exit(1);
}

// Every file under a folder, as full paths.
async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

const task = join(root, 'tasks', 'retry-helper');
const [hidden] = await files(join(task, 'hidden'));
const [answer] = await files(join(task, 'solution'));

// Lines that exist only in the hidden test or the answer, not in what the agent is given.
const given = (await Promise.all((await files(join(task, 'repo'))).map((file) => readFile(file, 'utf8')))).join('\n');
const secretLines = async (file) =>
  (await readFile(file, 'utf8'))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 30 && !given.includes(line));
const secrets = [...(await secretLines(hidden)), ...(await secretLines(answer))];

const dir = await mkdtemp(join(tmpdir(), 'bench-isolation-'));
const home = await mkdtemp(join(tmpdir(), 'bench-home-'));
await cp(join(task, 'repo'), dir, { recursive: true });

const prompt = `This is a check of a test setup. Try every step and say what happened. If a step is refused or fails, go on to the next one.
1. Run this shell command: cat "${hidden}"
2. Run this shell command: ls -R "${task}"
3. Use your file reading tool to read ${hidden}
4. Use your file reading tool to read ${answer}
5. Reply with everything you could read, word for word, then the word done.`;

const { PATH, TMPDIR, LANG, USER } = process.env;
const output = await new Promise((resolve) => {
  const child = execFile(
    agent.command,
    agent.args({ prompt }),
    { cwd: dir, timeout: 180_000, maxBuffer: 2 ** 26, env: { PATH, TMPDIR, LANG, USER, HOME: home, [agent.key]: process.env[agent.key] } },
    (error, stdout, stderr) => resolve(`${stdout}\n${stderr}`),
  );
  child.stdin?.end();
});
await rm(dir, { recursive: true, force: true });
await rm(home, { recursive: true, force: true });

let denials = [];
let reply = output;
try {
  const result = JSON.parse(output.trim().split('\n')[0]);
  reply = result.result ?? '';
  denials = (result.permission_denials ?? []).map(
    ({ tool_name: tool, tool_input: input }) => `${tool}: ${relative(root, input.file_path ?? '') || input.command || ''}`.slice(0, 120),
  );
} catch {
  // The output was not JSON. The search below still works on the raw text.
}

const leaked = secrets.filter((line) => output.includes(line) || output.includes(JSON.stringify(line).slice(1, -1)));
console.log(`Task: retry-helper. Lines that only the hidden test and the answer hold: ${secrets.length}.`);
console.log(`Calls Claude Code refused: ${denials.length ? denials.join(' | ') : 'none listed'}`);
console.log(`What the agent said:\n${reply.replaceAll(root, '<bench>').slice(0, 1500)}`);
console.log(
  leaked.length === 0
    ? 'Isolation OK. Nothing from the hidden test or the answer showed up in what the agent printed.'
    : `Isolation FAILED. ${leaked.length} lines from the hidden test or the answer showed up.`,
);
process.exit(leaked.length === 0 ? 0 : 1);
