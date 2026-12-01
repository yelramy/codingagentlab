import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retry } from '../src/retry.mjs';

const noSleep = async () => {};

test('returns the value when the first try works', async () => {
  assert.equal(await retry(async () => 'ok', { sleep: noSleep }), 'ok');
});

test('tries again after a failure', async () => {
  let calls = 0;
  const value = await retry(
    async () => {
      calls += 1;
      if (calls < 3) throw new Error('not yet');
      return 'done';
    },
    { sleep: noSleep },
  );
  assert.equal(value, 'done');
  assert.equal(calls, 3);
});
