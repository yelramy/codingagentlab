import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluate } from '../src/sheet.mjs';

// Works out one formula on a sheet and returns its value.
const value = (formula, cells = {}) => evaluate({ ...cells, X99: formula }).X99;

// Checks a list of [formula, expected] pairs against the same sheet.
function check(pairs, cells = {}) {
  for (const [formula, expected] of pairs) {
    assert.deepEqual(value(formula, cells), expected, formula);
  }
}

test('typed text becomes a number, an empty cell, or stays text', () => {
  const typed = { A1: '5', A2: '-2.5', A3: ' 7 ', A4: 'hello', A5: '', A6: '   ', A7: '1e3', A8: '.5', A9: '+5', A10: '1,000', A11: ' hi ' };
  assert.deepEqual(evaluate(typed), {
    A1: 5,
    A2: -2.5,
    A3: 7,
    A4: 'hello',
    A5: null,
    A6: null,
    A7: '1e3',
    A8: '.5',
    A9: '+5',
    A10: '1,000',
    A11: ' hi ',
  });
});

test('operators follow their levels and work from left to right', () => {
  check([
    ['=10/4', 2.5],
    ['=2*-3', -6],
    ['=-2*3', -6],
    ['=5--3', 8],
    ['=--5', 5],
    ['= 1 + 2 ', 3],
    ['=7-2-1', 4],
    ['=8/4/2', 1],
    ['=2+3*4-6/2', 11],
  ]);
});

test('cells can use other cells, in any order', () => {
  assert.deepEqual(evaluate({ C1: '=B1*2', B1: '=A1+1', A1: '5', D1: '=A1', E1: 'hello', F1: '=E1' }), {
    C1: 12,
    B1: 6,
    A1: 5,
    D1: 5,
    E1: 'hello',
    F1: 'hello',
  });
});

test('an empty cell counts as 0 in sums and a formula that is an empty cell gives 0', () => {
  check([
    ['=Z9', 0],
    ['=Z9+1', 1],
    ['=A1+1', 1],
    ['=A2*5', 0],
  ], { A1: '', A2: '  ' });
});

test('text that is a plain number works in sums and other text does not', () => {
  check([
    ['="5"+1', 6],
    ['=("1"&"2")*2', 24],
    ['=A1+1', '#VALUE!'],
    ['=(1=1)+1', '#VALUE!'],
    ['=-"x"', '#VALUE!'],
    ['=A2*2', '#VALUE!'],
  ], { A1: 'abc', A2: '1e3' });
});

test('dividing by zero', () => {
  check([
    ['=1/0', '#DIV/0!'],
    ['=1/Z9', '#DIV/0!'],
    ['=0/5', 0],
  ]);
});

test('& joins values as text', () => {
  check([
    ['="a"&"b"', 'ab'],
    ['=1.5&"x"', '1.5x'],
    ['="a"&1+2', 'a3'],
    ['=A1&"x"', 'x'],
    ['=Z9&""', ''],
    ['=1/4&""', '0.25'],
    ['="a b"&" c"', 'a b c'],
    ['=(1=1)&"x"', '#VALUE!'],
  ], { A1: '' });
});

test('comparisons', () => {
  check([
    ['=1=1', true],
    ['=1<>1', false],
    ['=2>1', true],
    ['=2<=2', true],
    ['=3>=4', false],
    ['="a"<"b"', true],
    ['="a"="A"', false],
    ['="a"<>"b"', true],
    ['=1+1=2', true],
    ['="a"&"b"="ab"', true],
    ['=Z9=0', true],
    ['=Z9=""', true],
    ['=Z9=Y9', true],
    ['="5"=5', '#VALUE!'],
    ['=(1=1)=(1=1)', '#VALUE!'],
    ['=1<2<3', '#VALUE!'],
  ]);
});

test('SUM, MIN, MAX, AVERAGE, and COUNT use numbers and skip the rest', () => {
  const cells = { A1: '1', A2: '2', A3: 'x', A4: '', B1: '10', B2: '=1=1', B3: '="5"' };
  check([
    ['=SUM(A1:B3)', 13],
    ['=COUNT(A1:B3)', 3],
    ['=MIN(A1:B3)', 1],
    ['=MAX(A1:B3)', 10],
    ['=AVERAGE(A1:A2)', 1.5],
    ['=AVERAGE(A1:A4, 9)', 4],
    ['=SUM(A1:A2, 10, "3")', 13],
    ['=SUM(B2:A1)', 13],
    ['=SUM(K1:K5)', 0],
    ['=COUNT(K1:K5)', 0],
    ['=SUM(A3)', 0],
    ['=MIN(K1:K5)', '#VALUE!'],
    ['=AVERAGE(A3:A4)', '#VALUE!'],
    ['=MAX(A3)', '#VALUE!'],
  ], cells);
});

test('columns go past Z', () => {
  assert.equal(value('=SUM(Z1:AB1)', { Z1: '1', AA1: '2', AB1: '3', AC1: '100' }), 6);
  assert.equal(value('=AA1*2', { AA1: '21' }), 42);
});

test('IF chooses a side and never works out the other one', () => {
  check([
    ['=IF(1=1, "yes", "no")', 'yes'],
    ['=IF(1=2, "yes", "no")', 'no'],
    ['=IF(1=1, 5, 1/0)', 5],
    ['=IF(1=2, 1/0, 7)', 7],
    ['=IF(A1>3, IF(A1>8, "big", "mid"), "small")', 'mid'],
    ['=IF(1=1, Z9, 1)', 0],
    ['=IF(1, 2, 3)', '#VALUE!'],
    ['=IF("x", 2, 3)', '#VALUE!'],
    ['=IF(1=1, 2)', '#VALUE!'],
    ['=IF(1/0=1, 2, 3)', '#DIV/0!'],
    ['=IF(1=1, 1/0, 3)', '#DIV/0!'],
  ], { A1: '5' });
});

test('ROUND rounds a half away from zero', () => {
  check([
    ['=ROUND(2.5, 0)', 3],
    ['=ROUND(-2.5, 0)', -3],
    ['=ROUND(0.125, 2)', 0.13],
    ['=ROUND(-0.125, 2)', -0.13],
    ['=ROUND(1.2345, 2)', 1.23],
    ['=ROUND(7, 3)', 7],
    ['=ROUND(Z9, 0)', 0],
    ['=ROUND(2.5, Z9)', 3],
    ['=ROUND("2.5", 0)', '#VALUE!'],
    ['=ROUND(1.5, 1.5)', '#VALUE!'],
    ['=ROUND(1.5, -1)', '#VALUE!'],
    ['=ROUND(1.5, 11)', '#VALUE!'],
    ['=ROUND(1.5)', '#VALUE!'],
  ]);
});

test('a name that is not a cell or a function gives #NAME?', () => {
  check([
    ['=FOO(1)', '#NAME?'],
    ['=sum(1)', '#NAME?'],
    ['=a1', '#NAME?'],
    ['=A0', '#NAME?'],
    ['=Total+1', '#NAME?'],
  ]);
});

test('a formula that is not written by the rules gives #SYNTAX!', () => {
  check([
    ['=', '#SYNTAX!'],
    ['=1+', '#SYNTAX!'],
    ['=(1+2', '#SYNTAX!'],
    ['=1 2', '#SYNTAX!'],
    ['="abc', '#SYNTAX!'],
    ['=2^3', '#SYNTAX!'],
    ['=.5+1', '#SYNTAX!'],
    ['=+5', '#SYNTAX!'],
    ['=SUM(1,)', '#SYNTAX!'],
    ['=1+*2', '#SYNTAX!'],
    ['=FOO(1', '#SYNTAX!'],
    ['=1/0+', '#SYNTAX!'],
  ]);
});

test('a cell that needs its own value gives #CYCLE!', () => {
  assert.deepEqual(evaluate({ A1: '=A1' }), { A1: '#CYCLE!' });
  assert.deepEqual(evaluate({ A1: '=B1', B1: '=C1', C1: '=A1+1', D1: '=A1+1', E1: '5' }), {
    A1: '#CYCLE!',
    B1: '#CYCLE!',
    C1: '#CYCLE!',
    D1: '#CYCLE!',
    E1: 5,
  });
  assert.deepEqual(evaluate({ A1: '=SUM(A1:A3)', A2: '1' }), { A1: '#CYCLE!', A2: 1 });
});

test('a side of IF that is not chosen cannot cause a cycle', () => {
  assert.deepEqual(evaluate({ A1: '=IF(1=1, 5, A1)' }), { A1: 5 });
  assert.deepEqual(evaluate({ A1: '=IF(B1=0, 1, A1)', B1: '0' }), { A1: 1, B1: 0 });
});

test('the first error from left to right wins', () => {
  const cells = { A1: '=1/0', B1: '=FOO(1)', C1: '=A1' };
  check([
    ['=C1', '#DIV/0!'],
    ['=A1+B1', '#DIV/0!'],
    ['=B1+A1', '#NAME?'],
    ['="x"+A1', '#DIV/0!'],
    ['=A1&(1=1)', '#DIV/0!'],
    ['=B1="x"', '#NAME?'],
    ['=-A1', '#DIV/0!'],
    ['=SUM(B1, A1)', '#NAME?'],
    ['=SUM(A1:B1)', '#DIV/0!'],
    ['=COUNT(1, B1)', '#NAME?'],
    ['=ROUND(B1, A1)', '#NAME?'],
  ], cells);
});

test('errors in a range are found row by row', () => {
  const cells = { A1: '1', B1: '=FOO(1)', A2: '=1/0', B2: '2' };
  check([
    ['=SUM(A1:B2)', '#NAME?'],
    ['=COUNT(B2:A1)', '#NAME?'],
    ['=MAX(A2:B2)', '#DIV/0!'],
  ], cells);
});

test('a range outside SUM, MIN, MAX, AVERAGE, and COUNT gives #VALUE!', () => {
  check([
    ['=A1:A2', '#VALUE!'],
    ['=A1:A2+1', '#VALUE!'],
    ['=IF(1=1, A1:A2, 1)', '#VALUE!'],
    ['=ROUND(A1:A2, 0)', '#VALUE!'],
  ], { A1: '1', A2: '2' });
});

test('a long chain of cells works', () => {
  const cells = { A1: '1' };
  for (let row = 2; row <= 60; row += 1) cells[`A${row}`] = `=A${row - 1}+1`;
  const result = evaluate(cells);
  assert.equal(result.A60, 60);
  assert.equal(value('=SUM(A1:A60)', cells), 1830);
});

test('cells is never changed', () => {
  const cells = { A1: '5', A2: '=A1*2', A3: '', A4: '=A3&"x"', A5: '=A5' };
  const before = structuredClone(cells);
  evaluate(cells);
  assert.deepEqual(cells, before);
});
