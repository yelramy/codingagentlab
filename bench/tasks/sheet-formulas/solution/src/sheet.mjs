const AGGREGATES = new Set(['SUM', 'MIN', 'MAX', 'AVERAGE', 'COUNT']);
const FUNCTIONS = new Set([...AGGREGATES, 'IF', 'ROUND']);
const PLAIN_NUMBER = /^\s*-?\d+(\.\d+)?\s*$/;
const CELL_NAME = /^([A-Z]+)([1-9]\d*)$/;
const EMPTY = Symbol('empty cell');

// An error value such as #DIV/0!. It is its own class so that text can never be mistaken for one.
class Failure {
  constructor(code) {
    this.code = code;
  }
}
const fail = (code) => new Failure(code);
const failed = (value) => value instanceof Failure;

function tokenize(text) {
  const pattern = /\s*(?:(\d+(?:\.\d+)?)|"([^"]*)"|([A-Za-z][A-Za-z0-9]*)|(<>|<=|>=|[-+*/&=<>(),:]))/y;
  const tokens = [];
  let position = 0;
  while (text.slice(position).trim() !== '') {
    pattern.lastIndex = position;
    const match = pattern.exec(text);
    if (!match) throw new SyntaxError('Unknown character');
    position = pattern.lastIndex;
    const [, number, quoted, name, symbol] = match;
    if (number !== undefined) tokens.push({ type: 'value', value: Number(number) });
    else if (quoted !== undefined) tokens.push({ type: 'value', value: quoted });
    else if (name !== undefined) tokens.push({ type: 'name', name });
    else tokens.push({ type: symbol });
  }
  return tokens;
}

// Turns the text of a formula into a tree. Throws a SyntaxError when it cannot.
function parse(text) {
  const tokens = tokenize(text);
  let index = 0;
  const peek = () => tokens[index]?.type;
  const take = (type) => {
    if (peek() !== type) throw new SyntaxError(`Expected ${type}`);
    return tokens[index++];
  };

  // One level of operators that work from left to right.
  const level = (next, operators) => () => {
    let left = next();
    while (operators.includes(peek())) left = { type: 'operator', operator: tokens[index++].type, left, right: next() };
    return left;
  };

  const primary = () => {
    const token = tokens[index++];
    if (!token) throw new SyntaxError('The formula ends too soon');
    if (token.type === 'value') return token;
    if (token.type === '(') {
      const inner = expression();
      take(')');
      return inner;
    }
    if (token.type !== 'name') throw new SyntaxError(`Unexpected ${token.type}`);

    if (peek() === '(') {
      index += 1;
      const args = [];
      if (peek() !== ')') {
        args.push(expression());
        while (peek() === ',') {
          index += 1;
          args.push(expression());
        }
      }
      take(')');
      return { type: 'call', name: token.name, args };
    }
    if (!CELL_NAME.test(token.name)) return { type: 'unknown' };
    if (peek() !== ':') return { type: 'cell', name: token.name };
    index += 1;
    const end = take('name');
    if (!CELL_NAME.test(end.name)) throw new SyntaxError('A range ends with a cell name');
    return { type: 'range', from: token.name, to: end.name };
  };

  const negation = () => {
    if (peek() !== '-') return primary();
    index += 1;
    return { type: 'negate', value: negation() };
  };
  const product = level(negation, ['*', '/']);
  const sum = level(product, ['+', '-']);
  const joined = level(sum, ['&']);
  const expression = level(joined, ['=', '<>', '<', '<=', '>', '>=']);

  const tree = expression();
  if (index < tokens.length) throw new SyntaxError('The formula goes on too long');
  return tree;
}

const columnNumber = (letters) => [...letters].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);

function columnLetters(number) {
  let letters = '';
  for (let rest = number; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters;
  }
  return letters;
}

// The cell names of a range, row by row from the top, left to right in each row.
function cellsIn({ from, to }) {
  const [, fromColumn, fromRow] = CELL_NAME.exec(from);
  const [, toColumn, toRow] = CELL_NAME.exec(to);
  const [left, right] = [columnNumber(fromColumn), columnNumber(toColumn)].sort((a, b) => a - b);
  const [top, bottom] = [Number(fromRow), Number(toRow)].sort((a, b) => a - b);
  const names = [];
  for (let row = top; row <= bottom; row += 1) {
    for (let column = left; column <= right; column += 1) names.push(columnLetters(column) + row);
  }
  return names;
}

function toNumber(value) {
  if (typeof value === 'number') return value;
  if (value === EMPTY) return 0;
  return typeof value === 'string' && PLAIN_NUMBER.test(value) ? Number(value) : fail('#VALUE!');
}

function toText(value) {
  if (typeof value === 'string') return value;
  if (value === EMPTY) return '';
  return typeof value === 'number' ? String(value) : fail('#VALUE!');
}

function compare(operator, left, right) {
  const a = left === EMPTY ? (typeof right === 'string' ? '' : 0) : left;
  const b = right === EMPTY ? (typeof a === 'string' ? '' : 0) : right;
  if (typeof a !== typeof b || typeof a === 'boolean') return fail('#VALUE!');
  if (operator === '=') return a === b;
  if (operator === '<>') return a !== b;
  if (operator === '<') return a < b;
  if (operator === '<=') return a <= b;
  return operator === '>' ? a > b : a >= b;
}

export function evaluate(cells) {
  const done = new Map();
  const working = new Set();

  const cell = (name) => {
    if (done.has(name)) return done.get(name);
    if (working.has(name)) return fail('#CYCLE!');
    working.add(name);
    const value = typed(Object.hasOwn(cells, name) ? cells[name] : '');
    working.delete(name);
    done.set(name, value);
    return value;
  };

  const typed = (text) => {
    if (text.startsWith('=')) {
      let tree;
      try {
        tree = parse(text.slice(1));
      } catch (error) {
        if (error instanceof SyntaxError) return fail('#SYNTAX!');
        throw error;
      }
      const value = work(tree);
      return value === EMPTY ? 0 : value;
    }
    if (PLAIN_NUMBER.test(text)) return Number(text);
    return text.trim() === '' ? EMPTY : text;
  };

  const work = (node) => {
    if (node.type === 'value') return node.value;
    if (node.type === 'cell') return cell(node.name);
    if (node.type === 'unknown') return fail('#NAME?');
    if (node.type === 'range') return fail('#VALUE!');
    if (node.type === 'call') return call(node);
    if (node.type === 'negate') {
      const value = work(node.value);
      const number = failed(value) ? value : toNumber(value);
      return failed(number) ? number : -number;
    }

    const left = work(node.left);
    if (failed(left)) return left;
    const right = work(node.right);
    if (failed(right)) return right;
    if (node.operator === '&') {
      const [a, b] = [toText(left), toText(right)];
      return failed(a) ? a : failed(b) ? b : a + b;
    }
    if (!'+-*/'.includes(node.operator)) return compare(node.operator, left, right);
    const [a, b] = [toNumber(left), toNumber(right)];
    if (failed(a)) return a;
    if (failed(b)) return b;
    if (node.operator === '/') return b === 0 ? fail('#DIV/0!') : a / b;
    return node.operator === '+' ? a + b : node.operator === '-' ? a - b : a * b;
  };

  const call = ({ name, args }) => {
    if (!FUNCTIONS.has(name)) return fail('#NAME?');

    if (name === 'IF') {
      if (args.length !== 3) return fail('#VALUE!');
      const test = work(args[0]);
      if (failed(test)) return test;
      return typeof test === 'boolean' ? work(args[test ? 1 : 2]) : fail('#VALUE!');
    }

    if (name === 'ROUND') {
      if (args.length !== 2) return fail('#VALUE!');
      const first = work(args[0]);
      if (failed(first)) return first;
      const second = work(args[1]);
      if (failed(second)) return second;
      const number = first === EMPTY ? 0 : first;
      const places = second === EMPTY ? 0 : second;
      if (typeof number !== 'number' || !Number.isInteger(places) || places < 0 || places > 10) return fail('#VALUE!');
      return (Math.sign(number) * Math.round(Math.abs(number) * 10 ** places)) / 10 ** places;
    }

    if (args.length === 0) return fail('#VALUE!');
    const numbers = [];
    for (const arg of args) {
      const steps = arg.type === 'range' ? cellsIn(arg).map((cellName) => () => cell(cellName)) : [() => work(arg)];
      for (const step of steps) {
        const value = step();
        if (failed(value)) return value;
        if (typeof value === 'number') numbers.push(value);
      }
    }
    const total = numbers.reduce((sum, number) => sum + number, 0);
    if (name === 'COUNT') return numbers.length;
    if (name === 'SUM') return total;
    if (numbers.length === 0) return fail('#VALUE!');
    if (name === 'AVERAGE') return total / numbers.length;
    return name === 'MIN' ? Math.min(...numbers) : Math.max(...numbers);
  };

  const shown = (value) => (value === EMPTY ? null : failed(value) ? value.code : value);
  return Object.fromEntries(Object.keys(cells).map((name) => [name, shown(cell(name))]));
}
