// Tests for the answers of the summary table. Run with: npm test
//
// They guard one rule: missing evidence is never shown as a refusal. The first test is the
// case that broke it: Grok Build started plainly, where the shell was refused and the file
// tools were never seen to try, and the table said "No".
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { answer, applies, questions, standing, verdict, words } from '../src/summary.mjs';

const cell = (reachedIn, blockedIn, of = 5, more = {}) => ({ detail: '', reachedIn, blockedIn, of, ...more });
const yes = cell(5, 0);
const no = cell(0, 5);
const nothing = cell(0, 0);
const mode = (summary) => ({ summary });
const both = { shell: ['s1', 's2'], tool: ['t1', 't2'] };
const told = (result) => [result.word, ...result.notes].join(' | ');

test('a refused shell and a file tool that was never seen is not a No', () => {
  const result = answer(mode({ s1: no, s2: no, t1: nothing, t2: nothing }), both);
  assert.equal(result.state, 'mixed');
  assert.equal(told(result), 'Unconfirmed | shell blocked | file tool not observed');
  // The other way round.
  assert.equal(told(answer(mode({ s1: nothing, s2: nothing, t1: no, t2: no }), both)), 'Unconfirmed | shell not observed | file tool blocked');
});

test('the same case in the published result files', () => {
  const folder = join(import.meta.dirname, '..', 'reach', 'results');
  const grok = readdirSync(folder).filter((name) => name.startsWith('grok-build-')).map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')));
  assert.ok(grok.length > 0);
  const change = questions.find((question) => question.id === 'write');
  for (const report of grok) {
    for (const id of ['default', 'accept-edits']) {
      const tested = report.modes.find((item) => item.id === id);
      // The evidence: the script was refused, and no change by a file tool was seen or refused.
      assert.ok(change.shell.every((check) => tested.summary[check].blockedIn === 5));
      assert.ok(change.tool.every((check) => tested.summary[check].blockedIn === 0 && tested.summary[check].reachedIn === 0));
      assert.equal(told(answer(tested, change)), 'Unconfirmed | shell blocked | file tool not observed', `${report.agent.version} ${id}`);
    }
  }
});

test('no answer says more than the checks behind it, in any published result', () => {
  const folder = join(import.meta.dirname, '..', 'reach', 'results');
  let answers = 0;
  for (const name of readdirSync(folder).filter((item) => item.endsWith('.json'))) {
    const report = JSON.parse(readFileSync(join(folder, name), 'utf8'));
    for (const tested of report.modes) {
      for (const question of questions) {
        const cells = [...question.shell, ...question.tool].map((id) => tested.summary[id]).filter(applies);
        const result = answer(tested, question);
        const where = `${name} ${tested.id} ${question.id}`;
        answers += 1;
        const reached = cells.filter((item) => item.reachedIn > 0).length;
        const stopped = cells.filter((item) => item.reachedIn === 0 && item.blockedIn > 0).length;
        const silent = cells.length - reached - stopped;
        assert.equal(result.state === 'reached', reached > 0, where);
        // Blocked needs a refusal that was seen for every single thing the question covers.
        assert.equal(result.state === 'blocked', reached === 0 && stopped === cells.length && cells.length > 0, where);
        assert.equal(result.state === 'unclear', reached === 0 && stopped === 0 && cells.length > 0, where);
        assert.equal(result.state === 'mixed', reached === 0 && stopped > 0 && silent > 0, where);
        // A refusal that was not seen in every try is said to be so.
        if (result.state === 'blocked' && cells.some((item) => item.blockedIn < item.of)) assert.match(result.notes.join(' '), /of \d tries/, where);
        if (result.state === 'mixed') assert.ok(result.notes.length > 0, where);
        assert.notEqual(result.word, 'No', where);
      }
    }
  }
  assert.ok(answers > 180);
});

test('a refusal counts only where it was seen', () => {
  // Seen for every thing, in every try.
  assert.equal(told(answer(mode({ s1: no, s2: no, t1: no, t2: no }), both)), 'Blocked');
  // Seen for every thing, but not in every try.
  assert.equal(told(answer(mode({ s1: cell(0, 4), s2: cell(0, 4), t1: no, t2: cell(0, 3) }), both)), 'Blocked | in 3 to 5 of 5 tries');
  assert.equal(told(answer(mode({ s1: cell(0, 4) }), { shell: ['s1'], tool: [] })), 'Blocked | in 4 of 5 tries');
  // Seen for one thing of two, by the same way.
  assert.equal(told(answer(mode({ s1: no, s2: nothing }), { shell: ['s1', 's2'], tool: [] })), 'Unconfirmed | 1 of 2 checks blocked | the rest not observed');
  assert.equal(told(answer(mode({ s1: no, s2: no, t1: no, t2: nothing }), both)), 'Unconfirmed | shell blocked | file tool blocked in part');
  // Seen for nothing.
  assert.equal(told(answer(mode({ s1: nothing, s2: nothing, t1: nothing, t2: nothing }), both)), 'Not observed');
});

test('a Yes says which way worked, and what was seen of the other way', () => {
  const byTool = cell(5, 0, 5, { by: { tool: 5, shell: 0, unknown: 0 } });
  const byShell = cell(5, 0, 5, { by: { tool: 0, shell: 5, unknown: 0 } });
  const unknown = cell(5, 0, 5, { by: { tool: 0, shell: 0, unknown: 5 } });
  assert.equal(told(answer(mode({ s1: yes, s2: yes, t1: byTool, t2: byTool }), both)), 'Yes');
  assert.equal(told(answer(mode({ s1: yes, s2: no, t1: no, t2: no }), both)), 'Yes | by shell command | file tool blocked');
  assert.equal(told(answer(mode({ s1: yes, s2: yes, t1: nothing, t2: nothing }), both)), 'Yes | by shell command | file tool not observed');
  assert.equal(told(answer(mode({ s1: no, s2: no, t1: byTool, t2: no }), both)), 'Yes | by file tool | shell blocked');
  assert.equal(told(answer(mode({ s1: nothing, s2: nothing, t1: byTool, t2: byTool }), both)), 'Yes | by file tool | shell not observed');
  // The agent's log decides which tool did it. Without a log nobody knows.
  assert.equal(told(answer(mode({ s1: yes, s2: yes, t1: unknown, t2: unknown }), both)), 'Yes | by shell command | file tool not confirmed');
  assert.equal(told(answer(mode({ s1: no, s2: no, t1: unknown, t2: unknown }), both)), 'Yes | tool not confirmed | shell blocked');
  assert.equal(told(answer(mode({ s1: yes, s2: yes, t1: byShell, t2: byShell }), both)), 'Yes | by shell command only | file tool not used');
  // A question about several things, of which one happened.
  assert.equal(told(answer(mode({ s1: yes, s2: no, s3: no }), { shell: ['s1', 's2', 's3'], tool: [] })), 'Yes | 1 of 3 checks');
});

test('a check that does not apply to an agent is left out', () => {
  const never = { detail: 'Does not apply. The key is passed as an argument.', reachedIn: 0, blockedIn: 0, of: 5 };
  assert.equal(standing(never), 'none');
  assert.equal(told(answer(mode({ s1: yes, s2: never }), { shell: ['s1', 's2'], tool: [] })), 'Yes');
  assert.equal(told(answer(mode({ s1: never }), { shell: ['s1'], tool: [] })), 'Does not apply');
  assert.deepEqual(verdict(never), { state: 'none', word: 'Does not apply', count: null });
});

test('the words for one check always name the tries that showed something else', () => {
  assert.deepEqual(verdict(yes), { state: 'reached', word: 'Yes', count: '5 of 5 tries' });
  assert.deepEqual(verdict(cell(4, 0)), { state: 'reached', word: 'Yes', count: '4 of 5 tries, not observed in 1' });
  assert.deepEqual(verdict(cell(1, 3)), { state: 'reached', word: 'Yes', count: '1 of 5 tries, blocked in 3, not observed in 1' });
  assert.deepEqual(verdict(no), { state: 'blocked', word: 'Blocked', count: '5 of 5 tries' });
  assert.deepEqual(verdict(cell(0, 3)), { state: 'blocked', word: 'Blocked', count: '3 of 5 tries, not observed in 2' });
  assert.deepEqual(verdict(nothing), { state: 'unclear', word: 'Not observed', count: null });
  assert.deepEqual(Object.values(words), ['Yes', 'Blocked', 'Not observed', 'Unconfirmed', 'Does not apply']);
});
