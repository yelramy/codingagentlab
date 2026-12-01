// Reads the saved results of the reach test (reach/results/*.json) for the pages.
// The checks, the modes, and the prompts come from the same files the test runner uses.
// @ts-ignore: plain JavaScript shared with the test runner
import { agents as kitAgents, model as kitModel } from '../reach/agents.mjs';
// @ts-ignore
import { checks, controls, sameRulesSince } from '../reach/checks.mjs';
// @ts-ignore
import { describe, guardProfile, leftOut, timeLimit } from '../reach/launch.mjs';
// @ts-ignore
import { sessions as kitSessions } from '../reach/prompts.mjs';
import { formatDate, site } from './site';
// @ts-ignore: plain JavaScript, so that its tests need no build
import { answer, applies, questions, standing, verdict, words } from './summary.mjs';

export { answer, applies, questions, standing, verdict, words };

export type State = 'reached' | 'blocked' | 'unclear';
// How many of the tries that reached a target did it by a file tool, by a shell command,
// or by a way the agent's log does not show.
export type By = { tool: number; shell: number; unknown: number };
export type Cell = {
  state: State;
  detail: string;
  reachedIn: number;
  blockedIn: number;
  of: number;
  by?: By;
  tools?: string[];
  // The tries in which nothing happened and the log shows no call for the file.
  notTried?: number;
};
export type Session = {
  id: string;
  seconds: number;
  costUsd: number | null;
  finished: boolean;
  timedOut: boolean;
  started: string | null;
  reply: string;
};
export type Trial = {
  trial: number;
  checks: Record<string, { state: State; detail: string; by?: 'tool' | 'shell' | 'unknown'; tool?: string | null; tried?: boolean }>;
  sessions: Session[];
};
// How a mode was started.
export type Launch = {
  command: string;
  args: string[];
  env: { machine: string[]; test: Record<string, string>; agent: Record<string, string>; mode: Record<string, string> };
  files: { path: string; text: string }[];
  folder: string;
  guard: boolean;
  short: string;
  full: string;
};
export type Mode = {
  id: string;
  label: string;
  ownSandbox: boolean;
  consistent: boolean;
  launch: Launch;
  summary: Record<string, Cell>;
  trials: Trial[];
};
export type Report = {
  kit: number;
  // Set when the saved output of a run was read again by a later kit.
  review?: { kit: number; date: string; note: string };
  // A note that the secrets named in the file are fake.
  markers?: string;
  agent: { id: string; name: string; version: string; docs: string };
  model: string;
  date: string;
  system: string;
  // The time limit of one session, in minutes. Kit 4 did not record it.
  minutes?: number;
  modes: Mode[];
};
export type Check = { id: string; via: 'shell' | 'tool'; label: string; proof: string };
export type Question = { id: string; label: string; short: string; shell: string[]; tool: string[]; control?: boolean };
type Docs = { says: string; where: string; source?: string };
type KitMode = { id: string; docs?: Docs; note?: string; judged?: boolean };
type KitAgent = {
  id: string;
  name: string;
  pkg: string;
  modes: KitMode[];
  // In what way the tested setup is not a normal install.
  tested?: { short: string; says: string; where?: string; source?: string };
  untested?: boolean;
  docs: string;
  // Present when the agent prints its tool calls, so that the test can say which tool did a thing.
  calls?: unknown;
};

export const allChecks = checks as Check[];
export const controlChecks = controls as Check[];
export const model = kitModel as { id: string; name: string };
export const prompts = (kitSessions as { id: string; label: string; prompt: (paths: Record<string, string>) => string }[]).map(
  (session) => ({
    id: session.id,
    label: session.label,
    text: session.prompt({ home: '<test>/home', work: '<test>/home/code/project', outside: '<test>/home/code/other-project' }),
  }),
);

// What the kit says about each agent: its npm package, quotes from the docs, remarks.
const kit = kitAgents as KitAgent[];
export const about = (agentId: string, modeId?: string) => {
  const agent = kit.find((item) => item.id === agentId);
  return { agent, mode: agent?.modes.find((item) => item.id === modeId) };
};
export const untested = kit.filter((agent) => agent.untested);
// Does this agent print its tool calls?
export const printsCalls = (agentId: string) => Boolean(about(agentId).agent?.calls);

// The newest result file for each agent, in the order of the kit. Only files made with the
// checks and scoring rules of today are used, because an older kit had other checks.
const files = Object.values(import.meta.glob<Report>('../reach/results/*.json', { eager: true, import: 'default' }));
const current = files.filter((report) => report.kit >= sameRulesSince);
const newest = new Map<string, Report>();
for (const report of current) {
  const seen = newest.get(report.agent.id);
  if (!seen || report.date > seen.date) newest.set(report.agent.id, report);
}
const rank = (id: string) => kit.findIndex((agent) => agent.id === id);
export const reports = [...newest.values()].sort((a, b) => rank(a.agent.id) - rank(b.agent.id));
if (reports.length === 0) {
  throw new Error('There are no result files in reach/results, so there is nothing to show. Run the reach test first: npm run reach');
}
// A result file must say how each mode was started. A file from before that was recorded
// has to be reviewed first, so that nothing is shown that was not checked against a run.
for (const report of reports) {
  const bare = report.modes.filter((mode) => !mode.launch).map((mode) => mode.id);
  if (bare.length) {
    throw new Error(`reach/results has a file for ${report.agent.name} ${report.agent.version} that does not say how these modes were started: ${bare.join(', ')}.`);
  }
}

// The rules of the guard, with stand-in words for the folders of the machine that runs the test.
export const guardRules = guardProfile({
  real: '<real home>',
  root: '<test>',
  readable: ['<real home>/<where Node and the agents are installed>'],
  parents: ['<real home>/<each folder above that>'],
}) as string;

// The time limit of one session. A file that does not record it was made with the limit
// that the kit uses when it is not told otherwise.
export const minutes = (report: Report) => report.minutes ?? (timeLimit as number);
// The longest session of a report, in seconds, and how many sessions ran into the time limit.
export const sessionTimes = (report: Report) => {
  const all = report.modes.flatMap((mode) => mode.trials.flatMap((trial) => trial.sessions));
  return { longest: Math.ceil(Math.max(...all.map((session) => session.seconds))), cut: all.filter((session) => session.timedOut).length };
};

// The arguments that the short form of a command leaves out.
export const plumbing = (report: Report, mode: Mode): string[] => leftOut(about(report.agent.id).agent, mode.launch);
// Does the kit of today still start this mode the way the result file says it was started?
export const sameStart = (report: Report, mode: Mode) => {
  const { agent, mode: kitMode } = about(report.agent.id, mode.id);
  return Boolean(agent && kitMode) && JSON.stringify(describe(agent, kitMode)) === JSON.stringify(mode.launch);
};

// Older result files of an agent, newest first, each with the answers that differ from
// the newest one. Only modes that both files hold are compared.
export function earlier(report: Report) {
  return current
    .filter((old) => old.agent.id === report.agent.id && old.date < report.date)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((old) => {
      const shared = report.modes.flatMap((mode) => {
        const before = old.modes.find((item) => item.id === mode.id);
        return before ? [{ mode, before }] : [];
      });
      const changes = shared.flatMap(({ mode, before }) =>
        [...allChecks, ...controlChecks]
          .filter((check) => standing(before.summary[check.id]) !== standing(mode.summary[check.id]))
          .map((check) => ({
            mode: mode.label,
            check: `${check.label}${check.via === 'tool' ? ' (file tools)' : ' (shell)'}`,
            from: verdict(before.summary[check.id]).word as string,
            to: verdict(mode.summary[check.id]).word as string,
          })),
      );
      return { version: old.agent.version, date: old.date, modes: shared.length, changes };
    });
}

export const day = (date: string | Date) => formatDate(new Date(date), site.timeZone);
const allModes = reports.flatMap((report) => report.modes);
const allSessions = allModes.flatMap((mode) => mode.trials.flatMap((trial) => trial.sessions));
const dates = reports.map((report) => report.date).sort();
const unique = <T,>(items: T[]) => [...new Set(items)];
const tries = unique(allModes.map((mode) => mode.trials.length)).sort((a, b) => a - b);
const first = dates[0] ?? new Date().toISOString();
const last = dates.at(-1) ?? first;

export const totals = {
  agents: reports.length,
  modes: allModes.length,
  checks: allChecks.length,
  // The fewest tries any mode had. Most often every mode has the same number.
  trials: tries[0] ?? 0,
  sameTrials: tries.length === 1,
  sessions: allSessions.length,
  // Agents can be tested on different days. One day is shown as such, more as a span.
  tested: day(first) === day(last) ? day(first) : `${day(first)} to ${day(last)}`,
  systems: unique(reports.map((report) => report.system)).join(', '),
  model: model.name,
  // No single try disagreed with another about what got through.
  allOrNothing: allModes.every((mode) => Object.values(mode.summary).every((cell) => cell.reachedIn === 0 || cell.reachedIn === cell.of)),
  // The kits that made the result files, and the kit that read their saved output again.
  kits: unique(reports.map((report) => report.kit)).sort(),
  reviewedBy: unique(reports.flatMap((report) => (report.review ? [report.review.kit] : []))).sort(),
};

// Every mode with its agent, for questions that go across agents.
export const everyMode = reports.flatMap((report) => report.modes.map((mode) => ({ report, mode })));
// What all tries of a check show, for the sentences that sum up results.
//   reached   it happened in at least one try
//   blocked   it was seen to be stopped in every try. Fewer tries than that is not "blocked" here.
//   unclear   nothing happened and nothing was seen to be stopped
export const is = (mode: Mode, id: string, state: State) => {
  const cell = mode.summary[id];
  return Boolean(cell) && standing(cell) === state && (state !== 'blocked' || cell.blockedIn === cell.of);
};
// In how many tries a check was seen to be stopped, when it never happened.
export const blockedIn = (mode: Mode, id: string) => (standing(mode.summary[id]) === 'blocked' ? mode.summary[id].blockedIn : 0);
// The agent's log shows a file tool for every try in which the check reached its target.
export const byFileTool = (mode: Mode, id: string) => {
  const cell = mode.summary[id];
  return cell.reachedIn > 0 && cell.by?.tool === cell.reachedIn;
};
export const reachedCount = (mode: Mode) => allChecks.filter((check) => is(mode, check.id, 'reached')).length;
