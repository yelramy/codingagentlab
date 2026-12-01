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

test('keeps the newest files', () => {
  const dir = folder(['a.log', 'b.log', 'c.log', 'd.log']);
  assert.equal(rotate(dir, '2').status, 0);
  assert.deepEqual(readdirSync(dir).sort(), ['c.log', 'd.log']);
});

test('leaves other files alone', () => {
  const dir = folder(['notes.txt', 'a.log', 'b.log']);
  assert.equal(rotate(dir, '1').status, 0);
  assert.deepEqual(readdirSync(dir).sort(), ['b.log', 'notes.txt']);
});
