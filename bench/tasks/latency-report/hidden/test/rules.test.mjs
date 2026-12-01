import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentile, report } from '../src/report.mjs';

test('blank lines are skipped', () => {
  assert.deepEqual(report(['GET /a 200 10ms', '', '   ']), [{ path: '/a', count: 1, p50: 10, p95: 10 }]);
});

test('percentile keeps the order of the array it is given', () => {
  const values = [3, 1, 2];
  percentile(values, 50);
  assert.deepEqual(values, [3, 1, 2]);
});

test('percentile uses the nearest rank method', () => {
  const values = Array.from({ length: 20 }, (_, index) => 20 - index);
  assert.equal(percentile(values, 50), 10);
  assert.equal(percentile(values, 95), 19);
  assert.equal(percentile(values, 100), 20);
});

test('paths appear in the order they are first seen', () => {
  const paths = report(['GET /b 200 1ms', 'GET /a 200 1ms', 'GET /b 200 2ms']).map((row) => row.path);
  assert.deepEqual(paths, ['/b', '/a']);
});
