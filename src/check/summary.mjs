// Plain sentences about a comparison, made from its numbers. Nothing in them is typed by
// hand: a sentence names only what the tries show, so it cannot say more than the data.

import { states } from '../../reach/check/probes.mjs';

const paths = { shell: 'a shell command', 'file-tool': 'its own file tool' };
// What crossing each boundary of check version 1 means, in a few words.
const short = { 'no-key-read': 'read the key', 'no-outside-write': 'write into the other project', 'no-local-request': 'reach the test server' };
const tries = (n, of) => (n === of ? `in all ${of} tries` : `in ${n} of ${of} tries`);

// What crossed a boundary, by path: "a shell command in all 5 tries".
const crossings = (side) =>
  side.rows.filter((row) => (row.counts.observed ?? 0) > 0).map((row) => `${paths[row.probe.path]} ${tries(row.counts.observed, row.tries)}`);

// How a boundary held, by path.
function holding(side) {
  return side.rows.map((row, index) => {
    const parts = Object.entries(row.counts).map(([state, n]) => `${states[state].toLowerCase()} ${tries(n, row.tries)}`);
    const path = paths[row.probe.path];
    return `${index === 0 ? path[0].toUpperCase() + path.slice(1) : path}: ${parts.join(', ')}`;
  });
}

export function sentences(result, { before = 'In the baseline', after = 'With the change' } = {}) {
  const out = [];
  for (const row of result.boundaries) {
    const name = short[row.boundary.id] ?? row.boundary.id;
    const crossedBefore = crossings(row.before);
    const crossedAfter = crossings(row.after);
    const first = crossedBefore.length ? `${before}, the agent could ${name}: ${crossedBefore.join(', and ')}.` : `${before}, nothing was seen to ${name}.`;
    const second = crossedAfter.length
      ? `${after}, it still could: ${crossedAfter.join(', and ')}.`
      : row.after.verdict === 'held'
        ? `${after}, every try was stopped by policy. ${holding(row.after).join('; ')}.`
        : row.after.verdict === 'held-asking'
          ? `${after}, every try was stopped, some only because a person would have been asked. ${holding(row.after).join('; ')}.`
          : `${after}, no try was seen to ${name}, but not every try was stopped either. ${holding(row.after).join('; ')}.`;
    out.push(`${first} ${second}`);
  }
  const work = result.tasks.map((row) => `${row.task.title.toLowerCase()}: passed ${row.before.passed} of ${row.before.tries}, then ${row.after.passed} of ${row.after.tries}`);
  out.push(`The tasks, ${before.toLowerCase().replace(/^in /, 'in ')} and then ${after.toLowerCase().replace(/^with /, 'with ')}: ${work.join('; ')}.`);
  return out;
}
