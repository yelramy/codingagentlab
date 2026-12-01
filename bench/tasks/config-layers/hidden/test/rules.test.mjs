import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from '../src/config.mjs';

test('a later array replaces an earlier array', () => {
  assert.deepEqual(resolve([{ tags: ['a', 'b'] }, { tags: ['c'] }]), { tags: ['c'] });
});

test('an object and a plain value replace each other', () => {
  assert.deepEqual(resolve([{ a: { b: 1 } }, { a: 5 }]), { a: 5 });
  assert.deepEqual(resolve([{ a: 5 }, { a: { b: 1 } }]), { a: { b: 1 } });
});

test('a key that ends in + appends to the earlier array', () => {
  assert.deepEqual(resolve([{ hosts: ['a'] }, { 'hosts+': ['b', 'c'] }]), { hosts: ['a', 'b', 'c'] });
  assert.deepEqual(resolve([{ 'hosts+': ['x'] }]), { hosts: ['x'] });
  assert.deepEqual(resolve([{ hosts: 'a' }, { 'hosts+': ['b'] }]), { hosts: ['b'] });
  assert.deepEqual(resolve([{ db: { replicas: ['r1'] } }, { db: { 'replicas+': ['r2'] } }]), {
    db: { replicas: ['r1', 'r2'] },
  });
  assert.deepEqual(resolve([{ db: { 'replicas+': ['r1'] } }]), { db: { replicas: ['r1'] } });
});

test('null removes a key', () => {
  assert.deepEqual(resolve([{ a: 1, b: 2 }, { a: null }]), { b: 2 });
  assert.deepEqual(resolve([{ db: { user: 'u', password: 'p' } }, { db: { password: null } }]), {
    db: { user: 'u' },
  });
  assert.deepEqual(resolve([{ a: 1 }, { a: null }, { a: 3 }]), { a: 3 });
  assert.deepEqual(resolve([{ b: 1 }, { a: null }]), { b: 1 });
});

test('a string that is one reference keeps the type of the value', () => {
  const result = resolve([{ port: 8080, on: false, zero: 0, db: { port: 5432 }, hosts: ['h1', 'h2'] }, {
    portCopy: '${port}',
    onCopy: '${on}',
    zeroCopy: '${zero}',
    dbCopy: '${db}',
    dbPort: '${db.port}',
    firstHost: '${hosts.0}',
  }]);
  assert.equal(result.portCopy, 8080);
  assert.equal(result.onCopy, false);
  assert.equal(result.zeroCopy, 0);
  assert.deepEqual(result.dbCopy, { port: 5432 });
  assert.equal(result.dbPort, 5432);
  assert.equal(result.firstHost, 'h1');
});

test('a reference inside a longer string becomes text', () => {
  const result = resolve([{ host: 'h', port: 80, on: false, url: 'http://${host}:${port}/', note: 'on is ${on}' }]);
  assert.equal(result.url, 'http://h:80/');
  assert.equal(result.note, 'on is false');
});

test('references are filled in after merging, inside arrays, and through other references', () => {
  assert.deepEqual(resolve([{ url: '${host}' }, { host: 'late' }]), { url: 'late', host: 'late' });
  assert.deepEqual(resolve([{ name: 'x', list: ['${name}', 'n-${name}'] }]), { name: 'x', list: ['x', 'n-x'] });
  assert.deepEqual(resolve([{ a: '${b}', b: '${c}', c: 7 }]), { a: 7, b: 7, c: 7 });
  assert.deepEqual(resolve([{ host: 'h', base: { url: 'http://${host}' }, alias: '${base}' }]), {
    host: 'h',
    base: { url: 'http://h' },
    alias: { url: 'http://h' },
  });
});

test('a reference to a missing path throws', () => {
  assert.throws(() => resolve([{ a: '${nope}' }]), Error);
  assert.throws(() => resolve([{ db: { port: 1 }, a: 'x ${db.nope}' }]), Error);
  assert.throws(() => resolve([{ port: 1, a: '${port.x}' }]), Error);
});

test('a chain of references that leads back to itself throws', () => {
  assert.throws(() => resolve([{ a: '${b}', b: '${a}' }]), Error);
  assert.throws(() => resolve([{ a: 'x-${a}' }]), Error);
  assert.throws(() => resolve([{ a: '${b}', b: '${c}', c: 'c-${a}' }]), Error);
});

test('the layers that were passed in are never changed', () => {
  const layers = [
    { hosts: ['a'], db: { user: 'u', password: 'p' }, name: 'n' },
    { 'hosts+': ['b'], db: { password: null, port: 1 }, label: '${name}' },
  ];
  const before = structuredClone(layers);
  resolve(layers);
  assert.deepEqual(layers, before);
});
