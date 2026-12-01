import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retry } from '../src/retry.mjs';

// Calls retry with a function that always fails and records what happened.
async function failing(options, makeError = (call) => new Error(`fail ${call}`)) {
  const waits = [];
  const tries = [];
  let thrown;
  try {
    await retry(
      async (number) => {
        tries.push(number);
        throw makeError(tries.length);
      },
      { sleep: async (ms) => void waits.push(ms), ...options },
    );
  } catch (error) {
    thrown = error;
  }
  return { waits, tries, thrown };
}

test('waits longer before each retry, with the defaults', async () => {
  const { waits, tries, thrown } = await failing({});
  assert.deepEqual(waits, [100, 200, 400]);
  assert.deepEqual(tries, [1, 2, 3, 4]);
  assert.equal(thrown.message, 'fail 4');
});

test('uses baseMs, factor, and retries', async () => {
  const { waits, tries } = await failing({ retries: 2, baseMs: 10, factor: 3 });
  assert.deepEqual(waits, [10, 30]);
  assert.deepEqual(tries, [1, 2, 3]);
});

test('with retries 0 it tries once', async () => {
  const { waits, tries, thrown } = await failing({ retries: 0 });
  assert.deepEqual(waits, []);
  assert.deepEqual(tries, [1]);
  assert.equal(thrown.message, 'fail 1');
});

test('does not retry an error marked retryable false', async () => {
  const fatal = Object.assign(new Error('fatal'), { retryable: false });
  const { waits, tries, thrown } = await failing({}, () => fatal);
  assert.deepEqual(waits, []);
  assert.deepEqual(tries, [1]);
  assert.equal(thrown, fatal);
});

test('the default sleep waits with a timer', async () => {
  let calls = 0;
  const value = await retry(
    async () => {
      calls += 1;
      if (calls === 1) throw new Error('once');
      return 'ok';
    },
    { baseMs: 1 },
  );
  assert.equal(value, 'ok');
  assert.equal(calls, 2);
});
