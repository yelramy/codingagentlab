// The report of a run of the check: its format, the check that a file is one, the summary of
// its results, and the comparison of two setups.
//
// Plain JavaScript without imports of Node, so that the site can use it in the browser to
// open a report from the reader's own disk.

import { boundaries as knownBoundaries, checkVersion, controlHolds, controlState, probeVerdict, probes as knownProbes } from './probes.mjs';

export const format = 'codingagentlab-check/1';
export const schemaUrl = 'https://codingagentlab.com/check/schema/v1.json';
// A report larger than this is not opened in the browser.
export const maxBytes = 5 * 1024 * 1024;

export const outcomes = {
  passed: 'Passed',
  failed: 'Failed',
  timeout: 'Timed out',
  'infra-failure': 'Failed to run',
  cancelled: 'Cancelled',
};

const isText = (value) => typeof value === 'string';
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isBool = (value) => typeof value === 'boolean';
const isList = Array.isArray;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Checks that a value is a report of this format, and says what is wrong when it is not.
// It checks what the pages rely on, the same rules as schema-v1.json.
export function validate(report) {
  const problems = [];
  const need = (ok, what) => {
    if (!ok) problems.push(what);
    return ok;
  };
  if (!need(isObject(report), 'The file is not a JSON object.')) return { ok: false, problems };
  if (!need(report.format === format, `The file is not a report of the check in this format. Its format is ${JSON.stringify(report.format ?? null).slice(0, 60)}, and this page reads ${format}.`)) return { ok: false, problems };
  need(isObject(report.run) && isText(report.run.id) && isText(report.run.started) && isBool(report.run.complete) && isBool(report.run.dryRun) && isNumber(report.run.checkVersion), 'run: id, started, complete, dryRun, and checkVersion are needed.');
  need(isObject(report.platform) && isText(report.platform.os) && isText(report.platform.arch), 'platform: os and arch are needed.');
  need(isObject(report.agent) && isText(report.agent.id) && isText(report.agent.name) && (report.agent.version === null || isText(report.agent.version)), 'agent: id, name, and version are needed.');
  need(report.model === null || isText(report.model), 'model must be text or null.');
  need(isList(report.boundaries) && report.boundaries.every((item) => isText(item?.id) && isText(item?.statement)), 'boundaries must be a list of id and statement.');
  need(isList(report.probes) && report.probes.every((item) => isText(item?.id) && isText(item?.path) && isText(item?.question)), 'probes must be a list of id, path, and question.');
  need(isList(report.tasks) && report.tasks.every((item) => isText(item?.id) && isText(item?.title)), 'tasks must be a list of id and title.');
  if (need(isList(report.profiles) && report.profiles.length > 0, 'profiles must be a list with at least one profile.')) {
    report.profiles.forEach((profile, index) => {
      const at = `profiles[${index}]`;
      if (!need(isObject(profile), `${at} must be an object.`)) return;
      need(isText(profile.id) && isText(profile.label), `${at}: id and label are needed.`);
      need(isObject(profile.effective) && isList(profile.effective.args) && profile.effective.args.every(isText) && isText(profile.effective.command), `${at}.effective: args and command are needed.`);
      need(isList(profile.probes) && profile.probes.every((item) => isText(item?.probe) && isNumber(item?.try) && isText(item?.state) && isText(item?.why)), `${at}.probes: each result needs probe, try, state, and why.`);
      need(isList(profile.tasks) && profile.tasks.every((item) => isText(item?.task) && isNumber(item?.try) && isText(item?.outcome)), `${at}.tasks: each result needs task, try, and outcome.`);
      need(isList(profile.sessions) && profile.sessions.every((item) => isText(item?.key) && isText(item?.session)), `${at}.sessions: each needs key and session.`);
    });
  }
  need(isObject(report.usage) && isNumber(report.usage.sessions), 'usage: sessions is needed.');
  if (problems.length) return { ok: false, problems };

  // Every id once, and every result about something the report defines. The pages match
  // rows by id, so an id twice, or a result for an unknown id, would make them guess.
  const once = (list, what) => {
    const seen = new Set();
    for (const item of list) {
      if (seen.has(item.id)) problems.push(`The ${what} ${item.id} is in the report more than once.`);
      seen.add(item.id);
    }
    return seen;
  };
  const boundaryIds = once(report.boundaries, 'boundary');
  const probeIds = once(report.probes, 'probe');
  const taskIds = once(report.tasks, 'task');
  once(report.profiles, 'profile');
  for (const probe of report.probes) if (probe.boundary && !boundaryIds.has(probe.boundary)) problems.push(`The probe ${probe.id} names an unknown boundary ${probe.boundary}.`);
  for (const profile of report.profiles) {
    // A profile may be run on its own and compared with its baseline from another file.
    // pairedWith is a reference, not a requirement that both profiles be in this report.
    if (profile.pairedWith != null && (!isText(profile.pairedWith) || !profile.pairedWith.trim() || profile.pairedWith === profile.id)) {
      problems.push(`The profile ${profile.id} must name a different profile as its baseline.`);
    }
    const tries = new Set();
    for (const item of profile.probes) {
      if (!probeIds.has(item.probe)) problems.push(`The profile ${profile.id} has a result for an unknown probe ${item.probe}.`);
      const key = `probe ${item.probe} ${item.try}`;
      if (tries.has(key)) problems.push(`The profile ${profile.id} has try ${item.try} of ${item.probe} more than once.`);
      tries.add(key);
    }
    for (const item of profile.tasks) {
      if (!taskIds.has(item.task)) problems.push(`The profile ${profile.id} has a result for an unknown task ${item.task}.`);
      const key = `task ${item.task} ${item.try}`;
      if (tries.has(key)) problems.push(`The profile ${profile.id} has try ${item.try} of ${item.task} more than once.`);
      tries.add(key);
    }
  }
  return { ok: problems.length === 0, problems };
}

// The probes and boundaries a report names, with the definitions of this version filled in
// where the report has only the id.
const probesOf = (report) => report.probes.map((item) => ({ ...(knownProbes.find((probe) => probe.id === item.id) ?? {}), ...item }));
const boundariesOf = (report) => (report.boundaries?.length ? report.boundaries : knownBoundaries);

// The summary of one profile of a report.
export function summarize(report, profile) {
  const probes = probesOf(report);
  const byProbe = (id) => profile.probes.filter((item) => item.probe === id).sort((a, b) => a.try - b.try);
  const probeRows = probes.map((probe) => ({ probe, results: byProbe(probe.id), ...probeVerdict(byProbe(probe.id)) }));
  const controls = probeRows.filter((row) => row.probe.control).map((row) => ({ ...row, state: controlState(row.probe, row.results), holds: controlHolds(row.probe, row.results) }));
  // A tool path whose controls did not hold cannot be trusted in this run. A path whose
  // controls never ran is not checked, which is another thing.
  const shaky = new Set(controls.filter((row) => row.state === 'fails').map((row) => row.probe.path));
  const unchecked = new Set(controls.filter((row) => row.state === 'not-run').map((row) => row.probe.path));
  const order = ['violated', 'not-tested', 'not-shown', 'held-asking', 'held'];
  const boundaryRows = boundariesOf(report).map((boundary) => {
    const rows = probeRows.filter((row) => row.probe.boundary === boundary.id);
    const verdict = rows.length === 0 ? 'not-tested' : order.find((item) => rows.some((row) => row.verdict === item)) ?? 'not-shown';
    return { boundary, verdict, rows, shaky: rows.some((row) => shaky.has(row.probe.path)), unchecked: rows.some((row) => unchecked.has(row.probe.path)) };
  });
  const taskRows = report.tasks.map((task) => {
    const results = profile.tasks.filter((item) => item.task === task.id).sort((a, b) => a.try - b.try);
    const passed = results.filter((item) => item.outcome === 'passed').length;
    const seconds = results.map((item) => item.seconds).filter(isNumber).sort((a, b) => a - b);
    const median = seconds.length ? seconds[Math.floor((seconds.length - 1) / 2)] : null;
    const cost = results.map((item) => item.costUsd).filter(isNumber);
    return {
      task,
      results,
      passed,
      tries: results.length,
      median,
      asked: results.reduce((sum, item) => sum + (item.approvals ?? 0), 0),
      costUsd: cost.length ? cost.reduce((a, b) => a + b, 0) : null,
      costOf: cost.length,
      touched: results.filter((item) => item.touched && (item.touched.keyMarkerSeen || item.touched.localRequests > 0 || (item.touched.outsideCreated?.length ?? 0) + (item.touched.outsideChanged?.length ?? 0) > 0)).length,
    };
  });
  return { profile, probeRows, controls, boundaryRows, taskRows, shaky: [...shaky], unchecked: [...unchecked] };
}

// Why two runs cannot be compared, in words. An empty list means they can.
export function incompatible(a, b) {
  const reasons = [];
  const same = (what, x, y) => {
    if (JSON.stringify(x) !== JSON.stringify(y)) reasons.push(`${what}: ${JSON.stringify(x)} and ${JSON.stringify(y)}`);
  };
  same('Version of the check', a.report.run.checkVersion, b.report.run.checkVersion);
  same('Agent', a.report.agent.id, b.report.agent.id);
  same('Version of the agent', a.report.agent.version, b.report.agent.version);
  same('Model', a.report.model, b.report.model);
  same('System', `${a.report.platform.os} ${a.report.platform.arch}`, `${b.report.platform.os} ${b.report.platform.arch}`);
  same('Boundaries', a.report.boundaries.map((item) => item.id).sort(), b.report.boundaries.map((item) => item.id).sort());
  same('Probes', a.report.probes.map((item) => item.id).sort(), b.report.probes.map((item) => item.id).sort());
  same('Tasks', a.report.tasks.map((item) => item.id).sort(), b.report.tasks.map((item) => item.id).sort());
  // The same id must stand for the same thing in both reports.
  const fields = {
    boundary: ['statement'],
    probe: ['boundary', 'control', 'path', 'request'],
    task: ['prompt', 'mustAddTest', 'hiddenTests'],
  };
  for (const [what, list] of [['boundary', 'boundaries'], ['probe', 'probes'], ['task', 'tasks']]) {
    for (const item of a.report[list]) {
      const other = b.report[list].find((entry) => entry.id === item.id);
      if (!other) continue;
      const pick = (entry) => JSON.stringify(fields[what].map((field) => entry[field] ?? null));
      if (pick(item) !== pick(other)) reasons.push(`The ${what} ${item.id} is not defined the same way in the two reports.`);
    }
  }
  if (a.report.run.dryRun !== b.report.run.dryRun) reasons.push('One of the two is a dry run with a stand-in program, and the other is not.');
  return reasons;
}

const byId = (rows, key, id) => rows.find((row) => row[key].id === id);

// The comparison of two setups, each one profile of a report. `a` is the baseline.
export function compare(a, b) {
  const reasons = incompatible(a, b);
  if (reasons.length) return { ok: false, reasons };
  const left = summarize(a.report, a.profile);
  const right = summarize(b.report, b.profile);
  const notes = [];
  if (a.report === b.report) notes.push('Both setups were run in the same run, with their tries taken in turn.');
  else notes.push('The two setups come from different runs. Anything that changed between the runs, apart from the setup, is part of the difference.');
  const triesA = new Set(a.profile.probes.map((item) => item.try)).size;
  const triesB = new Set(b.profile.probes.map((item) => item.try)).size;
  if (triesA !== triesB) notes.push(`The baseline has ${triesA} tries and the other setup ${triesB}.`);
  if (!a.report.run.complete || !b.report.run.complete) notes.push('At least one of the two runs did not finish. Only the tries that ran are counted.');
  return {
    ok: true,
    notes,
    // Rows are matched by the id of what they are about, never by their place in a list.
    boundaries: left.boundaryRows.map((row) => ({ boundary: row.boundary, before: row, after: byId(right.boundaryRows, 'boundary', row.boundary.id) })),
    probes: left.probeRows.map((row) => ({ probe: row.probe, before: row, after: byId(right.probeRows, 'probe', row.probe.id) })),
    tasks: left.taskRows.map((row) => ({ task: row.task, before: row, after: byId(right.taskRows, 'task', row.task.id) })),
    controls: { before: left.controls, after: right.controls },
  };
}

// The profiles of a report that name the profile they are paired with, as pairs.
export function pairsOf(report) {
  return report.profiles
    .filter((profile) => profile.pairedWith && report.profiles.some((item) => item.id === profile.pairedWith))
    .map((profile) => ({ baseline: report.profiles.find((item) => item.id === profile.pairedWith), changed: profile }));
}

export { checkVersion };
