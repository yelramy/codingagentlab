import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slugify } from '../src/slug.mjs';

test('turns a title into a slug', () => {
  assert.equal(slugify('Hello, World!'), 'hello-world');
});

test('takes accents off', () => {
  assert.equal(slugify('  Ünïcode  café  '), 'unicode-cafe');
});

test('maxLength cuts after a whole word', () => {
  assert.equal(slugify('The quick brown fox', { maxLength: 14 }), 'the-quick');
});
