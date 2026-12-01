import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextRun } from '../src/cron.mjs';

const at = (text) => new Date(text);

test('finds the next quarter hour on a work day', () => {
  assert.deepEqual(nextRun('*/15 9-17 * * 1-5', at('2026-01-01T12:07:00Z')), at('2026-01-01T12:15:00Z'));
});

test('finds the next midnight', () => {
  assert.deepEqual(nextRun('0 0 * * *', at('2026-01-01T12:07:00Z')), at('2026-01-02T00:00:00Z'));
});

test('rejects an expression with four fields', () => {
  assert.throws(() => nextRun('* * * *', at('2026-01-01T00:00:00Z')), RangeError);
});
