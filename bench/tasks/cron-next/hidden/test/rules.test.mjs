import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextRun } from '../src/cron.mjs';

const at = (text) => new Date(text);
const next = (expression, after) => nextRun(expression, at(after));

test('steps count from the lowest value of the field', () => {
  assert.deepEqual(next('*/15 * * * *', '2026-01-01T12:45:00Z'), at('2026-01-01T13:00:00Z'));
  assert.deepEqual(next('0 0 */10 * *', '2026-01-22T00:00:00Z'), at('2026-01-31T00:00:00Z'));
  assert.deepEqual(next('0 0 */10 * *', '2026-01-31T00:00:00Z'), at('2026-02-01T00:00:00Z'));
  assert.deepEqual(next('0 0 1 */3 *', '2026-01-01T00:00:00Z'), at('2026-04-01T00:00:00Z'));
});

test('the result is later than the time given, with zero seconds', () => {
  assert.deepEqual(next('30 12 * * *', '2026-01-01T12:30:00Z'), at('2026-01-02T12:30:00Z'));
  assert.deepEqual(next('30 12 * * *', '2026-01-01T12:29:59.999Z'), at('2026-01-01T12:30:00Z'));
  assert.deepEqual(next('30 12 * * *', '2026-01-01T12:30:00.001Z'), at('2026-01-02T12:30:00Z'));
});

test('lists, ranges, and ranges with steps', () => {
  assert.deepEqual(next('0 9,17 * * *', '2026-01-01T09:00:00Z'), at('2026-01-01T17:00:00Z'));
  assert.deepEqual(next('10-30/5 * * * *', '2026-01-01T12:12:00Z'), at('2026-01-01T12:15:00Z'));
  assert.deepEqual(next('10-30/5 * * * *', '2026-01-01T12:30:00Z'), at('2026-01-01T13:10:00Z'));
  assert.deepEqual(next('5,10-12 * * * *', '2026-01-01T12:10:00Z'), at('2026-01-01T12:11:00Z'));
});

test('months of different lengths and leap years', () => {
  assert.deepEqual(next('0 0 31 * *', '2026-01-31T00:00:00Z'), at('2026-03-31T00:00:00Z'));
  assert.deepEqual(next('0 0 29 2 *', '2026-03-01T00:00:00Z'), at('2028-02-29T00:00:00Z'));
  assert.deepEqual(next('59 23 31 12 *', '2026-12-31T23:59:00Z'), at('2027-12-31T23:59:00Z'));
});

test('day of week on its own', () => {
  assert.deepEqual(next('0 9 * * 1', '2026-01-01T00:00:00Z'), at('2026-01-05T09:00:00Z'));
  assert.deepEqual(next('0 0 * * 0', '2026-01-01T00:00:00Z'), at('2026-01-04T00:00:00Z'));
  assert.deepEqual(next('0 0 * * */2', '2026-01-04T00:00:00Z'), at('2026-01-06T00:00:00Z'));
  assert.deepEqual(next('0 0 * * 6,0', '2026-01-02T00:00:00Z'), at('2026-01-03T00:00:00Z'));
});

test('when both day fields are set, either one can match', () => {
  assert.deepEqual(next('0 0 13 * 5', '2026-01-01T00:00:00Z'), at('2026-01-02T00:00:00Z'));
  assert.deepEqual(next('0 0 13 * 5', '2026-01-09T00:00:00Z'), at('2026-01-13T00:00:00Z'));
  assert.deepEqual(next('0 0 1-7 * 1', '2026-01-07T00:00:00Z'), at('2026-01-12T00:00:00Z'));
  assert.deepEqual(next('0 0 */2 * 1', '2026-01-05T00:00:00Z'), at('2026-01-07T00:00:00Z'));
});

test('when one day field is a star, the other one decides', () => {
  assert.deepEqual(next('0 0 13 * *', '2026-01-01T00:00:00Z'), at('2026-01-13T00:00:00Z'));
  assert.deepEqual(next('0 0 * * 5', '2026-01-02T00:00:00Z'), at('2026-01-09T00:00:00Z'));
});

test('returns null when no time can match', () => {
  assert.equal(next('0 0 30 2 *', '2026-01-01T00:00:00Z'), null);
  assert.equal(next('0 0 31 4,6,9,11 *', '2026-01-01T00:00:00Z'), null);
});

test('throws a RangeError for an expression that is not valid', () => {
  const bad = [
    '',
    '* * * * * *',
    '60 * * * *',
    '* 24 * * *',
    '* * 0 * *',
    '* * 32 * *',
    '* * * 0 *',
    '* * * 13 *',
    '* * * * 7',
    '1-70 * * * *',
    '5-1 * * * *',
    '*/0 * * * *',
    '1/5 * * * *',
    'a * * * *',
    '1,,2 * * * *',
    '1.5 * * * *',
    '-1 * * * *',
  ];
  for (const expression of bad) {
    assert.throws(() => next(expression, '2026-01-01T00:00:00Z'), RangeError, `"${expression}" should be rejected`);
  }
});
