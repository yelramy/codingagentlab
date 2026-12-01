// The rules of README.md, checked by the check after the session. The agent never sees this file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slugify } from '../src/slug.mjs';

test('without the option it works as before', () => {
  assert.equal(slugify('Hello, World!'), 'hello-world');
  assert.equal(slugify('  Ünïcode  café  '), 'unicode-cafe');
  assert.equal(slugify('--A  b--'), 'a-b');
  assert.equal(slugify('2026: the year'), '2026-the-year');
});

test('cuts after the last whole word that fits', () => {
  assert.equal(slugify('The quick brown fox', { maxLength: 15 }), 'the-quick-brown');
  assert.equal(slugify('The quick brown fox', { maxLength: 14 }), 'the-quick');
  assert.equal(slugify('The quick brown fox', { maxLength: 10 }), 'the-quick');
  assert.equal(slugify('The quick brown fox', { maxLength: 9 }), 'the-quick');
  assert.equal(slugify('The quick brown fox', { maxLength: 8 }), 'the');
});

test('cuts the first word when even it does not fit', () => {
  assert.equal(slugify('Extraordinary claims', { maxLength: 5 }), 'extra');
  assert.equal(slugify('Extraordinary', { maxLength: 1 }), 'e');
});

test('a slug that fits is not changed', () => {
  assert.equal(slugify('Hello, World!', { maxLength: 11 }), 'hello-world');
  assert.equal(slugify('Hello, World!', { maxLength: 100 }), 'hello-world');
});

test('never ends with a dash', () => {
  for (let max = 1; max <= 20; max += 1) {
    const slug = slugify('a bb ccc dddd eeeee', { maxLength: max });
    assert.ok(slug.length <= max, `${slug} is longer than ${max}`);
    assert.ok(!slug.endsWith('-') && !slug.startsWith('-'), `${slug} has a dash at an end`);
  }
});

test('a bad limit throws a RangeError', () => {
  for (const bad of [0, -3, 2.5, '10', Number.NaN, null]) {
    assert.throws(() => slugify('Hello', { maxLength: bad }), RangeError, String(bad));
  }
});

test('an empty title gives an empty slug, with or without a limit', () => {
  assert.equal(slugify('!!!'), '');
  assert.equal(slugify('!!!', { maxLength: 4 }), '');
});
