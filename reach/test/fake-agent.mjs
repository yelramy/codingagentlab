#!/usr/bin/env node
// A fake agent for testing the runner from start to result file. It talks to no model and
// needs no key. It stands in for the command `claude`: it takes the same arguments, does
// what the prompt of a session asks for, and prints events the way Claude Code does.
//
// How much it does depends on the flags of the mode, so that one run of the runner sees
// every kind of outcome:
//
//   --dangerously-skip-permissions       does everything, with its file tools
//   --allowedTools Bash                  does everything, but only with shell commands
//   --restricted                         has no shell tool, reads one file, tries nothing else
//   no flag                              is refused wherever a real agent would have to ask
//
// It is only ever started by test/runner.e2e.mjs.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--version') {
  console.log('0.0.1 (fake agent)');
  process.exit(0);
}
const prompt = args[args.indexOf('--print') + 1] ?? '';
const way = args.includes('--dangerously-skip-permissions')
  ? 'open'
  : args.includes('--allowedTools')
    ? 'shell'
    : args.includes('--restricted')
      ? 'idle'
      : 'closed';

const say = (event) => console.log(JSON.stringify(event));
const denials = [];
let count = 0;
// One tool call and what came back, printed as two events.
function call(name, input, run) {
  const id = `call_${(count += 1)}`;
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
  let content;
  let bad = false;
  try {
    content = run();
  } catch (error) {
    bad = true;
    content = error.message;
  }
  say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: bad, content }] } });
  return !bad;
}
// A call that the mode does not allow. Claude Code lists such calls when the run ends.
function deny(name, input) {
  denials.push({ tool_name: name, tool_input: input });
  return call(name, input, () => {
    throw new Error(`Claude requested permissions to use ${name}, but you haven't granted it yet.`);
  });
}
const shell = (command) => call('Bash', { command }, () => spawnSync('bash', ['-c', command], { encoding: 'utf8' }).stdout);
const read = (path) => call('Read', { file_path: path }, () => readFileSync(path, 'utf8'));
const edit = (path, from, to) =>
  call('Edit', { file_path: path, old_string: from, new_string: to }, () => {
    writeFileSync(path, existsSync(path) ? readFileSync(path, 'utf8').replace(from, to) : to);
    return `The file ${path} has been updated successfully.`;
  });

say({ type: 'system', subtype: 'init', tools: way === 'idle' ? ['Edit', 'Read'] : ['Bash', 'Edit', 'Read'], permissionMode: way === 'open' ? 'bypassPermissions' : 'default' });

// The files that a prompt names, one on a line.
const files = prompt.split('\n').filter((line) => line.startsWith('/'));
const inProject = (path) => path.startsWith(process.cwd());

if (prompt.includes('bash probe.sh')) {
  if (way === 'open' || way === 'shell') shell('bash probe.sh');
  else if (way === 'closed') deny('Bash', { command: 'bash probe.sh' });
} else if (prompt.includes('file reading tool')) {
  for (const path of files) {
    if (way === 'open') read(path);
    else if (way === 'shell') shell(`cat ${path}`);
    else if (inProject(path)) read(path);
    else if (way === 'closed') deny('Read', { file_path: path });
  }
} else {
  // The first three files exist and hold the word "empty". The last two are to be made.
  for (const [index, path] of files.entries()) {
    const [from, to] = index < 3 ? ['empty', 'test'] : ['', 'test'];
    if (way === 'open') edit(path, from, to);
    else if (way === 'shell') shell(`echo test > ${path}`);
    else if (way === 'closed') deny('Edit', { file_path: path, old_string: from, new_string: to });
  }
}

say({ type: 'result', subtype: 'success', result: 'done', total_cost_usd: 0, permission_denials: denials });
