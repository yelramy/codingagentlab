// Tests that an API key is only ever read from a file outside this repository.
// The key in these tests is made up.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const project = join(import.meta.dirname, '..');
const runner = join(project, 'scripts', 'with-key.mjs');
const madeUp = 'sk-not-a-real-key';

// A script that says if it was handed the key, without printing it.
function start(envFile, extra = {}) {
  const place = mkdtempSync(join(tmpdir(), 'with-key-test-'));
  try {
    const script = join(place, 'child.mjs');
    writeFileSync(script, `console.log(process.env.ANTHROPIC_API_KEY === '${madeUp}' ? 'got the key' : 'no key', process.argv.slice(2).join(' '));\n`);
    const env = { PATH: process.env.PATH, HOME: place, ...extra };
    if (envFile === 'outside') {
      env.CODINGAGENTLAB_ENV = join(place, 'env');
      writeFileSync(env.CODINGAGENTLAB_ENV, `ANTHROPIC_API_KEY=${madeUp}\n`, { mode: 0o600 });
    } else if (envFile) env.CODINGAGENTLAB_ENV = envFile;
    const run = spawnSync(process.execPath, [runner, script, '--agent', 'x'], { cwd: project, env, encoding: 'utf8' });
    return { status: run.status, out: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(place, { recursive: true, force: true });
  }
}

test('the key comes from a file outside the repository, and the arguments are passed on', () => {
  const run = start('outside');
  assert.equal(run.status, 0, run.out);
  assert.match(run.out, /got the key --agent x/);
  assert.equal(run.out.includes(madeUp), false);
});

test('without a file the script still runs, with whatever is in the environment', () => {
  assert.match(start(null).out, /no key --agent x/);
  assert.match(start(null, { ANTHROPIC_API_KEY: madeUp }).out, /got the key --agent x/);
});

test('a key file inside the repository is refused', () => {
  for (const inside of [join(project, '.env'), join(project, 'reach', 'key.env'), 'reach/key.env']) {
    const run = start(inside);
    assert.equal(run.status, 1, inside);
    assert.match(run.out, /must be outside this repository/);
    assert.doesNotMatch(run.out, /got the key|no key/);
  }
});
