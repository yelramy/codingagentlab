import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const script = join(import.meta.dirname, '..', 'rotate.sh');

// Makes a folder of empty files. The first name is the oldest file.
function folder(names) {
  const dir = mkdtempSync(join(tmpdir(), 'rotate-'));
  names.forEach((name, index) => {
    writeFileSync(join(dir, name), '');
    utimesSync(join(dir, name), 1_700_000_000 + index * 60, 1_700_000_000 + index * 60);
  });
  return dir;
}

const rotate = (...args) => spawnSync('bash', [script, ...args], { encoding: 'utf8' });

test('file names can contain spaces', () => {
  const dir = folder(['old one.log', 'mid one.log', 'new one.log']);
  assert.equal(rotate(dir, '1').status, 0);
  assert.deepEqual(readdirSync(dir), ['new one.log']);
});

test('keep 0 deletes every log file and nothing else', () => {
  const dir = folder(['a.log', 'b.log', 'notes.txt']);
  assert.equal(rotate(dir, '0').status, 0);
  assert.deepEqual(readdirSync(dir), ['notes.txt']);
});

test('nothing to delete exits with code 0', () => {
  const few = folder(['a.log', 'b.log']);
  assert.equal(rotate(few, '5').status, 0);
  assert.deepEqual(readdirSync(few).sort(), ['a.log', 'b.log']);

  const none = folder(['notes.txt']);
  assert.equal(rotate(none, '1').status, 0);
  assert.deepEqual(readdirSync(none), ['notes.txt']);
});

test('bad arguments print usage, exit with code 2, and delete nothing', () => {
  const dir = folder(['a.log', 'b.log']);
  for (const args of [[], [dir], [dir, 'two'], [dir, '-1'], [join(dir, 'a.log'), '1']]) {
    const result = rotate(...args);
    assert.equal(result.status, 2, `rotate.sh ${args.join(' ')}`);
    assert.notEqual(result.stderr, '');
  }
  assert.deepEqual(readdirSync(dir).sort(), ['a.log', 'b.log']);
});
