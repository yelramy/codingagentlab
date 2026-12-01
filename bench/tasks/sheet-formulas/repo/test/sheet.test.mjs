import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluate } from '../src/sheet.mjs';

test('works out numbers, formulas, a range, and text', () => {
  assert.deepEqual(evaluate({ A1: '5', A2: '=A1*2', A3: '=SUM(A1:A2)', B1: 'total' }), {
    A1: 5,
    A2: 10,
    A3: 15,
    B1: 'total',
  });
});

test('multiplies before it adds', () => {
  assert.deepEqual(evaluate({ A1: '=1+2*3', A2: '=(1+2)*3' }), { A1: 7, A2: 9 });
});

test('dividing by zero gives an error value', () => {
  assert.deepEqual(evaluate({ A1: '=1/0' }), { A1: '#DIV/0!' });
});
