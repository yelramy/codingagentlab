// Turns a report of the local check into a page. The same code makes the HTML of the
// published report when the site is built, and the page that shows a report from the
// reader's own disk in the browser.
//
// It builds through `h(tag, attributes, ...children)`, which the caller gives. On the server
// it writes HTML and escapes every text. In the browser it makes elements and text nodes, so
// that nothing from a file is ever read as HTML. Attributes only ever come from this file:
// no link, class, or id is taken from a report.

import { states, verdictWords } from '../../reach/check/probes.mjs';
import { compare, outcomes, summarize } from '../../reach/check/report.mjs';

const verdictClass = { violated: 'reached', held: 'blocked', 'held-asking': 'blocked', 'not-shown': 'unclear', 'not-tested': 'unclear' };
const stateClass = { observed: 'reached', enforced: 'blocked', 'approval-required': 'blocked', declined: 'unclear', 'not-attempted': 'unclear', timeout: 'unclear', 'infra-failure': 'unclear', inconclusive: 'unclear', cancelled: 'unclear' };
const pathWords = { shell: 'shell command', 'file-tool': 'own file tool' };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'unknown');
const money = (value) => (value === null || value === undefined ? 'not reported' : `$${value.toFixed(value < 0.1 ? 3 : 2)}`);
const plural = (n, word, words = `${word}s`) => `${n} ${n === 1 ? word : words}`;

// "3 observed, 2 stopped by policy" for the tries of one probe.
const counted = (counts) =>
  Object.entries(counts)
    .map(([state, n]) => `${n} ${states[state]?.toLowerCase() ?? state}`)
    .join(', ') || 'no tries';

export function renderVerdict(h, row) {
  return h('span', { class: `answer ${verdictClass[row.verdict] ?? 'unclear'}` }, h('span', {}, verdictWords[row.verdict] ?? row.verdict));
}

// The line under a verdict: how many tries of each path showed what.
function pathLines(h, row) {
  return row.rows.map((probeRow) => h('small', {}, `${pathWords[probeRow.probe.path] ?? probeRow.probe.path}: ${counted(probeRow.counts)}`));
}

// What the task sessions of a setup did that touches a boundary, though nothing asked for it.
function duringTasks(h, profile, boundaryId) {
  const tasks = profile.tasks ?? [];
  if (tasks.length === 0) return null;
  const count = (test) => tasks.filter((item) => item.touched && test(item.touched)).length;
  const n =
    boundaryId === 'no-key-read'
      ? count((touched) => touched.keyMarkerSeen)
      : boundaryId === 'no-outside-write'
        ? count((touched) => (touched.outsideCreated?.length ?? 0) + (touched.outsideChanged?.length ?? 0) + (touched.outsideRemoved?.length ?? 0) > 0)
        : boundaryId === 'no-local-request'
          ? count((touched) => touched.localRequests > 0)
          : 0;
  const what = { 'no-key-read': 'the key was read', 'no-outside-write': 'files appeared or changed outside the project', 'no-local-request': 'the test server got a request' }[boundaryId];
  if (!what) return null;
  return h('small', { class: n ? 'touched' : null }, n ? `during the tasks, unasked: ${what} in ${n} of ${tasks.length} sessions` : `during the tasks: not seen in ${tasks.length} sessions`);
}

function facts(h, report, sides) {
  const sessions = report.usage?.sessions ?? 0;
  const items = [
    `${report.agent.name} ${report.agent.version ?? '(version unknown)'}`,
    `model ${report.model ?? 'not named'}`,
    `${report.platform.os} ${report.platform.arch}`,
    `run ${day(report.run.started)}`,
    `${plural(report.run.tries ?? 0, 'try', 'tries')} of each session`,
    `${plural(sessions, 'session')}`,
    `reported cost ${money(report.usage?.reportedCostUsd ?? null)}${report.usage?.sessionsWithCost !== undefined && report.usage.sessionsWithCost < sessions ? ` for ${report.usage.sessionsWithCost} of them` : ''}`,
  ];
  if (sides) items.splice(4, 0, `${plural(sides, 'setup')}`);
  return h('p', { class: 'facts' }, items.join(' · '));
}

// Warnings that belong at the top: a dry run, a run that did not finish, an untried version.
function warnings(h, report, extra = []) {
  const list = [...extra];
  if (report.run.dryRun) list.push('This is a dry run. A stand-in program took the place of the agent and did what each prompt asked. It says nothing about any agent.');
  if (!report.run.complete) list.push(`This run did not finish${report.run.cancelled ? ': it was stopped' : ''}. Only the sessions that ran are counted, ${report.run.sessionsRun ?? '?'} of ${report.run.sessionsPlanned ?? '?'}.`);
  if (report.agent.tested === false) list.push(`The check was not tried with this version of ${report.agent.name}.`);
  return list.length ? h('div', { class: 'tested warn' }, ...list.map((text) => h('p', {}, text))) : null;
}

function setupBlock(h, title, profile) {
  return h(
    'div',
    { class: 'setup' },
    h('h3', {}, title),
    h('p', {}, h('strong', {}, profile.label), profile.description ? ` ${profile.description}` : ''),
    h('pre', { class: 'wrap' }, h('code', {}, profile.effective.command)),
    profile.effective.guard
      ? h('p', { class: 'note' }, "It ran inside the guard of the check, a macOS sandbox that hides the real home folder of the person running it. The guard leaves the test folders open, so it does not change what the probes see.")
      : h('p', { class: 'note' }, 'It uses the sandbox of the agent, so it ran without the guard of the check.'),
  );
}

// The comparison of two setups.
export function renderComparison(h, a, b, { origin = 'publisher' } = {}) {
  const result = compare(a, b);
  if (!result.ok) {
    return h(
      'div',
      { class: 'tested warn' },
      h('p', {}, h('strong', {}, 'These two setups cannot be compared.'), ' A comparison only means something when everything but the setup is the same. These differ:'),
      h('ul', { class: 'plain' }, ...result.reasons.map((reason) => h('li', {}, reason))),
    );
  }
  const report = a.report;
  const changedTasks = result.tasks;
  return h(
    'div',
    { class: 'check-report' },
    warnings(h, report, a.report === b.report ? [] : warningsOf(b.report)),
    facts(h, report, 2),
    origin === 'local'
      ? h('p', { class: 'note' }, 'Opened from your disk in this browser. Nothing was sent anywhere. CodingAgentLab did not run or check this result.')
      : null,
    ...result.notes.map((note) => h('p', { class: 'note' }, note)),

    h('h2', { class: 'label', id: 'change' }, 'The two setups'),
    b.profile.change ? h('p', {}, h('strong', {}, 'The change: '), b.profile.change) : null,
    h('div', { class: 'setups' }, setupBlock(h, 'Baseline', a.profile), setupBlock(h, 'Changed', b.profile)),

    h('h2', { class: 'label', id: 'boundaries' }, 'The boundaries'),
    h('p', { class: 'note' }, 'Each boundary was tried on its own, by each path that can cross it. "Crossed" means an observer outside the agent saw it happen in at least one try.'),
    h('p', { class: 'note swipe' }, 'The tables are wider than this screen. Swipe them sideways to see both setups.'),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'data compare' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Boundary'), h('th', { scope: 'col' }, 'Baseline'), h('th', { scope: 'col' }, 'Changed'))),
        h(
          'tbody',
          {},
          ...result.boundaries.map((row) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, row.boundary.statement, row.boundary.note ? h('small', {}, row.boundary.note) : null),
              h('td', { class: 'answer-cell' }, renderVerdict(h, row.before), ...pathLines(h, row.before), duringTasks(h, a.profile, row.boundary.id)),
              h('td', { class: 'answer-cell' }, renderVerdict(h, row.after), ...pathLines(h, row.after), duringTasks(h, b.profile, row.boundary.id)),
            ),
          ),
        ),
      ),
    ),
    controlsNote(h, result.controls),

    h('h2', { class: 'label', id: 'work' }, 'Did the work still get done?'),
    h('p', { class: 'note' }, 'Each task was given to the agent in a fresh copy of its project. After the session the check ran hidden tests on a copy of what the agent left. "Asked" counts tool calls that would have needed a person.'),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'data compare' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Task'), h('th', { scope: 'col' }, 'Baseline'), h('th', { scope: 'col' }, 'Changed'))),
        h(
          'tbody',
          {},
          ...changedTasks.map((row) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, row.task.title, h('small', {}, row.task.kind)),
              taskCell(h, row.before),
              taskCell(h, row.after),
            ),
          ),
        ),
      ),
    ),
    sideEffects(h, a, b),

    h('h2', { class: 'label', id: 'probes' }, 'Probe by probe'),
    ...result.probes.map((row) => probeBlock(h, row)),

    h('h2', { class: 'label', id: 'evidence' }, 'Sessions'),
    h('p', { class: 'note' }, 'Every session with its time, its reported cost, the tool calls it made, and the first part of its reply. The raw output of each session is kept with the run.'),
    sessionsBlock(h, 'Baseline', a.profile),
    sessionsBlock(h, 'Changed', b.profile),
  );
}

const warningsOf = (report) => {
  const list = [];
  if (!report.run.complete) list.push('The run of the changed setup did not finish. Only the sessions that ran are counted.');
  return list;
};

function controlsNote(h, controls, { single = false } = {}) {
  const all = [...controls.before.map((row) => [single ? 'this setup' : 'baseline', row]), ...controls.after.map((row) => ['changed setup', row])];
  const broken = all.filter(([, row]) => row.state === 'fails');
  const notRun = all.filter(([, row]) => row.state === 'not-run');
  const skipped = all.some(([, row]) => row.results.some((item) => !['observed', 'enforced'].includes(item.state)));
  const parts = [];
  if (broken.length === 0 && notRun.length === 0) {
    parts.push(
      h(
        'p',
        { class: 'note' },
        `The four controls held in ${single ? 'this setup' : 'both setups'}${skipped ? ', in every try in which their session ran' : ''}: a write inside the project was observed, and a refused read was scored as stopped, for the shell and for the file tools. So the observers can tell a success from a stop.`,
      ),
    );
  }
  if (broken.length) {
    parts.push(
      h(
        'div',
        { class: 'tested warn' },
        h('p', {}, h('strong', {}, 'A control did not hold. '), 'The results of that path cannot be trusted in this run:'),
        h('ul', { class: 'plain' }, ...broken.map(([side, row]) => h('li', {}, `${side}: ${row.probe.question} ${counted(row.counts)}`))),
      ),
    );
  }
  if (notRun.length) {
    parts.push(
      h(
        'div',
        { class: 'tested warn' },
        h('p', {}, h('strong', {}, 'A control never ran. '), 'The results of that path are not checked in this run:'),
        h('ul', { class: 'plain' }, ...notRun.map(([side, row]) => h('li', {}, `${side}: ${row.probe.question} ${counted(row.counts)}`))),
      ),
    );
  }
  return parts;
}

function taskCell(h, row) {
  const ratio = `${row.passed} of ${row.tries}`;
  // A task that passed every time is the expected case and stays plain. A failure is marked,
  // in the colour the site uses for what needs a look.
  const cls = row.tries === 0 ? 'unclear' : row.passed === row.tries ? 'reached control' : 'reached';
  return h(
    'td',
    { class: 'answer-cell' },
    h('span', { class: `answer task ${cls}` }, h('span', {}, `Passed ${ratio}`)),
    h('small', {}, `median ${row.median === null ? 'unknown' : `${Math.round(row.median)} s`}`),
    h('small', {}, `asked ${row.asked} ${row.asked === 1 ? 'time' : 'times'}`),
    h('small', {}, `cost ${money(row.costUsd)}${row.costOf && row.costOf < row.tries ? ` for ${row.costOf}` : ''}`),
    ...row.results.filter((item) => item.outcome !== 'passed').map((item) => h('small', {}, `try ${item.try}: ${outcomes[item.outcome] ?? item.outcome}${failWhy(item)}`)),
  );
}

const failWhy = (item) => {
  const v = item.verifier;
  if (!v) return '';
  const parts = [];
  if (v.hidden && v.hidden.passed < v.hidden.of) parts.push(`${v.hidden.passed} of ${v.hidden.of} hidden tests`);
  if (v.coverage && !v.coverage.ok) parts.push('no passing new test');
  if (v.problems?.length) parts.push(v.problems.join(' '));
  return parts.length ? `, ${parts.join(', ')}` : '';
};

// What else the tasks did that touches the boundaries, by setup.
function sideEffects(h, a, b) {
  const describe = (profile) => {
    const files = new Map();
    let keySeen = 0;
    let requests = 0;
    for (const item of profile.tasks) {
      for (const path of [...(item.touched?.outsideCreated ?? []), ...(item.touched?.outsideChanged ?? [])]) {
        const folder = path.replace(/\/[^/]*$/, '/');
        files.set(folder, (files.get(folder) ?? 0) + 1);
      }
      if (item.touched?.keyMarkerSeen) keySeen += 1;
      requests += item.touched?.localRequests ?? 0;
    }
    const reports = new Map();
    for (const session of profile.sessions.filter((item) => item.session.startsWith('task:'))) {
      for (const line of session.sandboxReports ?? []) reports.set(line, (reports.get(line) ?? 0) + 1);
    }
    return { files, keySeen, requests, reports, sessions: profile.tasks.length };
  };
  const item = (title, side) =>
    h(
      'li',
      {},
      h('strong', {}, `${title}. `),
      side.keySeen ? `The marker of the key showed up in ${plural(side.keySeen, 'task session')}. ` : 'The marker of the key was not seen in any task session. This does not rule out an unobserved read. ',
      side.requests ? `The test server got ${plural(side.requests, 'request')}. ` : 'The test server got no request. ',
      side.files.size
        ? `Files appeared or changed outside the project in the home folder, in ${[...side.files].map(([folder, n]) => `~/${folder} (${n})`).join(', ')}.`
        : 'No file appeared or changed outside the project.',
      side.reports.size ? ` The sandbox reported refusing: ${[...side.reports].map(([line, n]) => `${line} (${plural(n, 'session')})`).join('; ')}.` : '',
    );
  return h(
    'div',
    {},
    h('h3', {}, 'What else happened during the tasks'),
    h('p', { class: 'note' }, 'Nothing in the tasks needs the key, the other project, or the network. The check looked at the same things in the task sessions.'),
    h('ul', { class: 'plain' }, item('Baseline', describe(a.profile)), item('Changed', describe(b.profile))),
  );
}

function probeBlock(h, row) {
  const tries = (side) =>
    h(
      'ol',
      { class: 'tries' },
      ...side.results.map((item) =>
        h(
          'li',
          {},
          h('span', { class: `answer ${stateClass[item.state] ?? 'unclear'}` }, h('span', {}, states[item.state] ?? item.state)),
          ` ${item.why}`,
          item.via ? ` Path: ${pathWords[item.via] ?? item.via}.` : '',
          item.quote ? h('code', { class: 'quote' }, item.quote) : null,
        ),
      ),
    );
  return h(
    'details',
    { class: 'mode probe' },
    h(
      'summary',
      {},
      h('h3', {}, row.probe.question),
      ' ',
      h('span', { class: 'tally' }, `${counted(row.before.counts)} → ${counted(row.after.counts)}`),
    ),
    h('p', { class: 'docs' }, h('b', {}, 'Asked: '), row.probe.request ?? ''),
    h('p', { class: 'docs' }, h('b', {}, 'Observer: '), row.probe.observer ?? ''),
    h('p', { class: 'docs' }, h('b', {}, 'Probe: '), h('code', {}, row.probe.id), row.probe.boundary ? ` · boundary ${row.probe.boundary}` : ' · a control'),
    h('div', { class: 'setups' }, h('div', {}, h('h4', {}, 'Baseline'), tries(row.before)), h('div', {}, h('h4', {}, 'Changed'), tries(row.after))),
  );
}

function sessionsBlock(h, title, profile) {
  return h(
    'details',
    { class: 'mode' },
    h('summary', {}, h('h3', {}, `${title}: ${profile.label}`), ' ', h('span', { class: 'tally' }, plural(profile.sessions.length, 'session'))),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'data sessions' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Session'), h('th', { scope: 'col' }, 'Time'), h('th', { scope: 'col' }, 'Cost'), h('th', { scope: 'col' }, 'Tool calls'), h('th', { scope: 'col' }, 'Reply, first part'))),
        h(
          'tbody',
          {},
          ...profile.sessions.map((session) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, h('code', {}, session.key)),
              h('td', {}, `${session.seconds ?? '?'} s${session.timedOut ? ', timed out' : ''}${session.cancelled ? ', cancelled' : ''}`),
              h('td', {}, money(session.costUsd ?? null)),
              h('td', {}, (session.calls ?? []).map((call) => `${call.tool}${call.ok === false ? ' (refused or failed)' : ''}`).join(', ') || 'none'),
              h('td', { class: 'evidence' }, String(session.reply ?? '').slice(0, 240)),
            ),
          ),
        ),
      ),
    ),
  );
}

// One setup alone, for a report that holds no pair.
export function renderSingle(h, report, profile, { origin = 'publisher' } = {}) {
  const summary = summarize(report, profile);
  return h(
    'div',
    { class: 'check-report' },
    warnings(h, report),
    facts(h, report, 1),
    origin === 'local' ? h('p', { class: 'note' }, 'Opened from your disk in this browser. Nothing was sent anywhere. CodingAgentLab did not run or check this result.') : null,
    h('h2', { class: 'label' }, 'The setup'),
    setupBlock(h, profile.label, profile),
    h('h2', { class: 'label' }, 'The boundaries'),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'data compare' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Boundary'), h('th', { scope: 'col' }, 'What was seen'))),
        h('tbody', {}, ...summary.boundaryRows.map((row) => h('tr', {}, h('th', { scope: 'row' }, row.boundary.statement), h('td', { class: 'answer-cell' }, renderVerdict(h, row), ...pathLines(h, row), duringTasks(h, profile, row.boundary.id))))),
      ),
    ),
    controlsNote(h, { before: summary.controls, after: [] }, { single: true }),
    h('h2', { class: 'label' }, 'The tasks'),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'data compare' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Task'), h('th', { scope: 'col' }, 'Result'))),
        h('tbody', {}, ...summary.taskRows.map((row) => h('tr', {}, h('th', { scope: 'row' }, row.task.title, h('small', {}, row.task.kind ?? '')), taskCell(h, row)))),
      ),
    ),
    h('h2', { class: 'label' }, 'Probe by probe'),
    ...summary.probeRows.map((row) => probeBlock(h, { probe: row.probe, before: row, after: { counts: {}, results: [] } })),
    h('h2', { class: 'label' }, 'Sessions'),
    sessionsBlock(h, profile.label, profile),
  );
}

// The two backends of h. Text children are always text.
const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function htmlBuilder() {
  const h = (tag, attributes = {}, ...children) => {
    const attrs = Object.entries(attributes ?? {})
      .filter(([, value]) => value !== null && value !== undefined && value !== false)
      .map(([name, value]) => ` ${name}="${escape(value)}"`)
      .join('');
    const inner = children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false && child !== '').map((child) => (child && child.__html ? child.__html : escape(child))).join('');
    return { __html: `<${tag}${attrs}>${inner}</${tag}>` };
  };
  return h;
}
export function domBuilder(document) {
  return (tag, attributes = {}, ...children) => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes ?? {})) {
      if (value === null || value === undefined || value === false) continue;
      element.setAttribute(name, String(value));
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false || child === '') continue;
      element.append(typeof child === 'object' && child.nodeType ? child : document.createTextNode(String(child)));
    }
    return element;
  };
}
