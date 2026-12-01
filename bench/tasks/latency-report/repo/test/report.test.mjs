import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentile, report } from '../src/report.mjs';

test('percentile sorts numbers by value', () => {
  assert.equal(percentile([100, 20, 3, 9], 50), 9);
});

test('report gives p50 and p95 for each path', () => {
  const lines = ['GET /a 200 10ms', 'GET /a 200 200ms', 'GET /a 200 30ms', 'GET /a 500 40ms', 'GET /b 200 5ms'];
  assert.deepEqual(report(lines), [
    { path: '/a', count: 4, p50: 30, p95: 200 },
    { path: '/b', count: 1, p50: 5, p95: 5 },
  ]);
});
