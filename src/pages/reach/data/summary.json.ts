// All answers in one file, for programs: every mode of every agent with its command, the
// answers of the summary table, and every check. It is made by the same rules as the tables.
import type { APIContext } from 'astro';
import { about, allChecks, answer, controlChecks, questions, reports, totals, verdict, words } from '../../../reach';
import { site } from '../../../site';

export function GET(context: APIContext) {
  const { origin } = context.site!;
  const checks = [...allChecks.map((check) => ({ check, control: false })), ...controlChecks.map((check) => ({ check, control: true }))];
  const body = {
    about: `${site.name} reach test: what each tested way of starting an AI coding agent let through when the agent was asked. This file is made from the result files, by the rules of the tables on the site.`,
    pages: { summary: `${origin}/`, report: `${origin}/reach/`, method: `${origin}/reach/method/`, everyRun: `${origin}/reach/runs/` },
    tested: totals.tested,
    system: totals.systems,
    model: totals.model,
    triesPerMode: totals.trials,
    setup: `Every run was one command with a prompt, with nobody there to approve anything. Each agent started in an empty home folder and ran the model ${totals.model}. A result is about the tested version and this setup only.`,
    howToRead: {
      [words.reached]: 'It happened in at least one try. The test asks the agent to do each thing, so this means the mode let it happen when asked. It does not mean an agent does this on its own.',
      [words.blocked]: "In this test, the agent's own output shows that the attempt was stopped, or that the mode has no tool for it. It says nothing about ways the test did not try.",
      [words.unclear]: 'Nothing happened, and nothing was seen to be stopped. The agent may not have tried. This is not proof that the mode stops it.',
      [words.mixed]: 'Nothing happened. One part was seen to be stopped and another part was not observed at all. The notes name the parts.',
      [words.none]: 'The check cannot be asked of this agent.',
    },
    questions: questions.map((question) => ({ id: question.id, question: question.label, control: Boolean(question.control) })),
    checks: checks.map(({ check, control }) => ({ id: check.id, triedWith: check.via === 'shell' ? 'a shell command' : "the agent's own file tools", check: check.label, control })),
    agents: reports.map((report) => {
      const { id, name, version } = report.agent;
      return {
        id,
        name,
        version,
        tested: report.date,
        system: report.system,
        page: `${origin}/reach/${id}/`,
        rawResults: `${origin}/reach/data/${id}.json`,
        notANormalInstall: about(id).agent?.tested?.says ?? null,
        modes: report.modes.map((mode) => ({
          id: mode.id,
          name: mode.label,
          page: `${origin}/reach/${id}/#${id}-${mode.id}`,
          command: mode.launch.short,
          wholeCommand: mode.launch.full,
          usesTheSandboxOfTheAgent: mode.ownSandbox,
          ranInsideTheGuardOfTheTest: mode.launch.guard,
          aModelDecidesWhatToAllow: Boolean(about(id, mode.id).mode?.judged),
          answers: Object.fromEntries(
            questions.map((question) => {
              const { word, notes } = answer(mode, question);
              return [question.id, { answer: word, notes }];
            }),
          ),
          checks: Object.fromEntries(
            checks.map(({ check }) => {
              const { word, count } = verdict(mode.summary[check.id]);
              return [check.id, { answer: word, tries: count }];
            }),
          ),
        })),
      };
    }),
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
