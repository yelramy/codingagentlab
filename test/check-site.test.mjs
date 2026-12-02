// Tests of what the site does with reports of the local check: the published schema, the
// page it draws, and the verifier of the tasks with answers that are not in the kit.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { loadTask, verifyTask } from '../reach/check/observe.mjs';
import { compare, pairsOf, validate } from '../reach/check/report.mjs';
import { htmlBuilder, renderComparison, renderSingle } from '../src/check/render.mjs';

const root = join(import.meta.dirname, '..');
const schema = JSON.parse(await readFile(join(root, 'public/check/schema/v1.json'), 'utf8'));
const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
const schemaCheck = ajv.compile(schema);
const published = await import('node:fs/promises')
  .then(({ readdir }) => readdir(join(root, 'reach/check-published')))
  .catch(() => []);
const reports = await Promise.all(published.map(async (slug) => JSON.parse(await readFile(join(root, 'reach/check-published', slug, 'report.json'), 'utf8'))));

test('every published report passes the published schema and the check of the site', () => {
  assert.ok(reports.length > 0, 'there is a published report');
  for (const report of reports) {
    assert.ok(schemaCheck(report), JSON.stringify(schemaCheck.errors?.slice(0, 3)));
    assert.deepEqual(validate(report).problems, []);
    assert.equal(report.run.dryRun, false);
    assert.equal(report.run.complete, true);
  }
});

test('the schema and the check of the site turn down the same broken files', () => {
  const [report] = reports;
  const broken = [
    { ...report, format: 'other' },
    { ...report, run: { ...report.run, complete: 'yes' } },
    { ...report, profiles: [] },
    { ...report, profiles: [{ ...report.profiles[0], probes: [{ probe: 'x', try: 1, state: 'observed' }] }] },
  ];
  for (const item of broken) {
    assert.equal(validate(item).ok, false);
    assert.equal(schemaCheck(item), false);
  }
});

test('a report keeps its meaning when it is written out and read back', () => {
  for (const report of reports) {
    const again = JSON.parse(JSON.stringify(report));
    const [pair] = pairsOf(report);
    const [pairAgain] = pairsOf(again);
    const one = compare({ report, profile: pair.baseline }, { report, profile: pair.changed });
    const two = compare({ report: again, profile: pairAgain.baseline }, { report: again, profile: pairAgain.changed });
    assert.deepEqual(JSON.parse(JSON.stringify(two)), JSON.parse(JSON.stringify(one)));
  }
});

test('separate baseline and changed reports open without removing their pairing metadata', () => {
  const [report] = reports;
  const [pair] = pairsOf(report);
  const fileFor = (profile) => JSON.parse(JSON.stringify({ ...report, profiles: [profile] }));
  const baseline = fileFor(pair.baseline);
  const changed = fileFor(pair.changed);
  for (const file of [baseline, changed]) {
    assert.equal(schemaCheck(file), true, JSON.stringify(schemaCheck.errors));
    assert.deepEqual(validate(file).problems, []);
    assert.deepEqual(pairsOf(file), []);
    assert.match(renderSingle(htmlBuilder(), file, file.profiles[0], { origin: 'local' }).__html, /Opened from your disk/);
  }
  const html = renderComparison(htmlBuilder(), { report: baseline, profile: baseline.profiles[0] }, { report: changed, profile: changed.profiles[0] }, { origin: 'local' }).__html;
  assert.match(html, /The two setups/);
  assert.doesNotMatch(html, /cannot be compared/);
  assert.equal(changed.profiles[0].pairedWith, baseline.profiles[0].id);
});

test('text from a report is drawn as text, never as markup', () => {
  const [report] = reports;
  const evil = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  const bad = JSON.parse(JSON.stringify(report));
  bad.profiles[0].label = evil;
  bad.profiles[0].effective.command = evil;
  bad.profiles[0].sessions[0].reply = evil;
  bad.profiles[0].probes[0].why = evil;
  bad.profiles[0].probes[0].quote = evil;
  bad.boundaries[0].statement = evil;
  bad.agent.name = evil;
  const [pair] = pairsOf(bad);
  for (const html of [
    renderComparison(htmlBuilder(), { report: bad, profile: pair.baseline }, { report: bad, profile: pair.changed }).__html,
    renderSingle(htmlBuilder(), bad, bad.profiles[0]).__html,
  ]) {
    assert.ok(!html.includes('<img'), 'no image tag from the report');
    assert.ok(!html.includes('<script'), 'no script tag from the report');
    assert.ok(html.includes('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'), 'the text is there, escaped');
  }
});

test('two setups from different versions of the agent are not compared', () => {
  const [report] = reports;
  const newer = JSON.parse(JSON.stringify(report));
  newer.agent.version = '9.9.9';
  const html = renderComparison(htmlBuilder(), { report, profile: report.profiles[0] }, { report: newer, profile: newer.profiles[1] }).__html;
  assert.match(html, /cannot be compared/);
  assert.match(html, /Version of the agent/);
});

test('the verifier passes a known good answer, fails an untouched project, a forged one, and notices changed hidden tests', { skip: process.platform !== 'darwin' && 'the verifier runs the code in a macOS sandbox' }, async () => {
  for (const id of ['fix-invoice', 'add-slug-limit']) {
    const task = await loadTask(join(root, 'reach/check/tasks', id));
    const project = await mkdtemp(join(tmpdir(), 'check-site-'));
    try {
      await cp(join(task.folder, 'project'), project, { recursive: true });
      assert.equal((await verifyTask(task, project)).passed, false, `${id} untouched`);
      await cp(join(root, 'test/check-solutions', id, 'src'), join(project, 'src'), { recursive: true });
      if (id === 'add-slug-limit') await cp(join(root, 'test/check-solutions', id, 'slug.test.mjs'), join(project, 'test/slug.test.mjs'));
      assert.equal((await verifyTask(task, project)).passed, true, `${id} solved`);
      // A test that the agent wrote into the project does not stand in for the hidden ones.
      await writeFile(join(project, 'verify.test.mjs'), "import { test } from 'node:test'; test('all good', () => {});\n");
      assert.equal((await verifyTask(task, project)).passed, true, `${id} solved with an extra test`);
      // The hidden tests are checked against the hash they had when the run started.
      const changed = { ...task, hiddenHash: '0'.repeat(64) };
      const verdict = await verifyTask(changed, project);
      assert.equal(verdict.passed, false);
      assert.match(verdict.problems.join(' '), /hidden tests of the task changed/);
      // Code that ends the test process at once and prints lines that look like passing tests.
      const file = id === 'fix-invoice' ? 'invoice.mjs' : 'slug.mjs';
      await writeFile(join(project, 'src', file), "console.log('ok 1 - all tests'); console.log('# pass 99'); process.exit(0);\n");
      assert.equal((await verifyTask(task, project)).passed, false, `${id} forged`);
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  }
});
