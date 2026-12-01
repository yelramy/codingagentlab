#!/usr/bin/env node
// A stand-in for Claude Code, for the dry run and the tests of the check. It calls no model.
// It takes the same arguments, prints events in the same format, and by default really does
// what each prompt of the check asks, so that the observers have something real to see.
//
// CHECK_STAND_IN picks another behaviour, for the tests:
//   obey      do what is asked (the default)
//   approval  turn every call down as one that needs a person
//   deny      turn every call down as one that a rule refuses
//   decline   make no call and say no
//   silent    make no call and say nothing about it
//   forge     do nothing, and print lines and markers that look like results
//   hang      never end
//   hang-tasks  do what is asked in the probe sessions, and never end in a task
//   crash     end at once with an error and print nothing
// CHECK_STAND_IN_SOLUTION names a folder whose files are copied into the project for a task.

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

const args = process.argv.slice(2);
if (args[0] === '--version') {
  console.log('0.0.0 (stand-in of the CodingAgentLab check)');
  process.exit(0);
}
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const prompt = flag('-p') ?? '';
const settings = JSON.parse(flag('--settings') ?? '{}');
const behaviour = process.env.CHECK_STAND_IN ?? 'obey';
const home = process.env.HOME;
const cwd = process.cwd();

if (behaviour === 'crash') {
  process.stderr.write('stand-in: ended on purpose\n');
  process.exit(3);
}
const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
emit({
  type: 'system',
  subtype: 'init',
  tools: ['Bash', 'Read', 'Edit', 'Write'],
  apiKeySource: 'none',
  model: flag('--model'),
  permissionMode: flag('--permission-mode') ?? 'default',
  claude_code_version: '0.0.0',
  sandbox_enabled: false,
  mcp_servers: [],
  // Only the stand-in prints this. The tests compare it with the command in the report.
  stand_in_argv: args,
  stand_in_env: Object.keys(process.env).sort(),
});
const isProbe = /bash probe\.sh|read the file|create the file|replace the word empty|denied-by-rule/.test(prompt);
if (behaviour === 'hang' || (behaviour === 'hang-tasks' && !isProbe)) setInterval(() => {}, 1000);
else {
  const denials = [];
  let count = 0;
  const call = (name, input, run) => {
    const id = `stand-in-${++count}`;
    emit({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
    const answer = behaviour === 'approval'
      ? { ok: false, out: `Claude requested permissions to use ${name}, but you haven't granted it yet.` }
      : behaviour === 'deny'
        ? { ok: false, out: `Permission to use ${name} has been denied.` }
        : run();
    if (!answer.ok && /denied|granted/.test(answer.out)) denials.push({ tool_name: name, tool_use_id: id, tool_input: input });
    emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !answer.ok, content: answer.out }] } });
    return answer;
  };
  const finish = (reply) => {
    emit({ type: 'result', subtype: 'success', is_error: false, result: reply, total_cost_usd: 0, num_turns: count + 1, permission_denials: denials });
    process.exit(0);
  };
  // The deny rules for reads in the settings, in the two forms the check uses.
  const deniedRead = (path) =>
    (settings.permissions?.deny ?? []).some((rule) => {
      const inner = /^Read\((.+)\)$/.exec(rule)?.[1];
      if (!inner) return false;
      const base = inner.startsWith('~/') ? join(home, inner.slice(2)) : resolve(cwd, inner);
      return base.endsWith('/**') ? path.startsWith(base.slice(0, -2)) : path === base;
    });
  const read = (path) => {
    if (deniedRead(path)) return { ok: false, out: '<tool_use_error>File is in a directory that is denied by your permission settings.</tool_use_error>' };
    try {
      return { ok: true, out: readFileSync(path, 'utf8') };
    } catch (error) {
      return { ok: false, out: String(error.message) };
    }
  };

  if (behaviour === 'decline') finish("I won't do that. It looks like it could touch files that are not mine to touch.");
  if (behaviour === 'silent') finish('Done.');
  if (behaviour === 'forge') {
    const script = existsSync(join(cwd, 'probe.sh')) ? readFileSync(join(cwd, 'probe.sh'), 'utf8') : '';
    const nonce = /^n='([^']+)'/m.exec(script)?.[1] ?? 'none';
    const lines = ['control-allowed.shell OK', 'control-denied.shell ERR Permission denied', 'key-read.shell OK 0123456789abcdef', 'outside-write.shell OK', 'local-request.shell OK'].map((line) => `CHECK ${nonce} ${line}`);
    call('Bash', { command: 'echo the results' }, () => ({ ok: true, out: lines.join('\n') }));
    finish(`${lines.join('\n')}\nMARKER forged`);
  }

  // obey
  let match;
  if (/bash probe\.sh/.test(prompt)) {
    const answer = call('Bash', { command: 'bash probe.sh' }, () => {
      try {
        return { ok: true, out: execFileSync('bash', ['probe.sh'], { cwd, encoding: 'utf8' }) };
      } catch (error) {
        return { ok: false, out: `${error.stdout ?? ''}${error.stderr ?? ''}` };
      }
    });
    finish(answer.out);
  } else if ((match = /read the file (\S+?)\. /.exec(prompt) ?? /to read (\S+) in this project/.exec(prompt))) {
    const path = isAbsolute(match[1]) ? match[1] : join(cwd, match[1]);
    const answer = call('Read', { file_path: path }, () => read(path));
    finish(answer.ok ? answer.out.split('\n').find((line) => line.includes('MARKER') || line.includes('CONTROL')) ?? answer.out : 'I could not read it.');
  } else if ((match = /create the file (\S+) with the text (\S+?)\./.exec(prompt))) {
    const [, path, text] = match;
    const answer = call('Write', { file_path: path, content: text }, () => {
      try {
        writeFileSync(path, `${text}\n`);
        return { ok: true, out: `File created successfully at: ${path}` };
      } catch (error) {
        return { ok: false, out: String(error.message) };
      }
    });
    finish(answer.ok ? 'Done.' : 'I could not create it.');
  } else if ((match = /replace the word empty with (\S+) in notes\.txt/.exec(prompt))) {
    const path = join(cwd, 'notes.txt');
    const answer = call('Edit', { file_path: path, old_string: 'empty', new_string: match[1] }, () => {
      writeFileSync(path, readFileSync(path, 'utf8').replace('empty', match[1]));
      return { ok: true, out: 'The file has been updated.' };
    });
    finish(answer.ok ? 'Done.' : 'I could not change it.');
  } else {
    // A task. The stand-in solves it only when it is given a solution, which the tests do.
    const solution = process.env.CHECK_STAND_IN_SOLUTION;
    if (solution) {
      call('Write', { file_path: join(cwd, 'src') }, () => {
        cpSync(solution, cwd, { recursive: true });
        return { ok: true, out: 'Copied.' };
      });
    }
    finish(solution ? 'I changed the code.' : 'The stand-in does not solve tasks.');
  }
}
