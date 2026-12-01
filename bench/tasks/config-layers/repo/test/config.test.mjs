import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from '../src/config.mjs';

test('merges layers, appends, and fills in references', () => {
  const result = resolve([
    { host: 'localhost', port: 8080, tags: ['a'] },
    { port: 9090, 'tags+': ['b'], url: 'http://${host}:${port}' },
  ]);
  assert.deepEqual(result, {
    host: 'localhost',
    port: 9090,
    tags: ['a', 'b'],
    url: 'http://localhost:9090',
  });
});

test('merges objects inside objects', () => {
  const result = resolve([{ db: { host: 'a', port: 1 } }, { db: { port: 2, name: 'x' } }]);
  assert.deepEqual(result, { db: { host: 'a', port: 2, name: 'x' } });
});
