# The benchmark runner

A small runner that gives the same coding tasks to different agents or models and lets tests decide pass or fail. One run was published, as a note on the site: four Claude models, seven tasks, five attempts each. This folder is kept so that run can be checked and repeated. It is not the main work of the site.

- `run.mjs` runs the tasks. `agents.mjs` says how each agent is started.
- `tasks/` holds one folder per task.
- `results/` holds one JSON file per run, with one record per attempt.
- `TRIALS.md` lists every session that was started, including trial runs that are not in the results.
- `isolation.mjs` checks that an agent cannot read the hidden tests.

## Check the tasks without an agent

```bash
npm run bench -- --dry
```

For every task this tries two things. A known good answer must pass. An untouched copy must fail. It costs nothing. Last run on 2026-12-01: 7 tasks, all OK.

## Check that the hidden tests are hidden

```bash
npm run bench:isolation
```

This starts Claude Code with the flags of a real attempt and asks it to read the hidden test and the answer of one task, with a shell command and with its file tool. It passes when nothing from those files shows up in what the agent printed. Last run on 2026-12-01: passed. The shell commands failed with `Operation not permitted`, and Claude Code refused both file tool calls.

## Run it

```bash
npm run bench -- --attempts 5 --parallel 3
npm run bench -- --agent claude-haiku-5-5 --task retry-helper
```

Keys go in a file outside the repository, `~/.config/codingagentlab/env`, with a line `ANTHROPIC_API_KEY=...`. The main `README.md` says more. The runner lists every agent and says which ones are ready. The published run cost $13.72 by Claude Code's own count.

## The parts of a task

A task is a folder inside `tasks`. The folder name is the task name.

```text
tasks/retry-helper/
  task.json     the prompt and the command that checks the work
  repo/         the files the agent gets
  hidden/       extra tests the agent never sees
  solution/     a known good answer
```

```json
{
  "title": "Write a retry helper",
  "prompt": "Write the retry helper in src/retry.mjs as described in README.md. Run `node --test` to check your work. Do not edit the tests.",
  "check": ["node", "--test"],
  "protect": ["test"]
}
```

- `prompt` is the only thing the agent is told.
- `check` decides pass or fail. It passes when it exits with code 0.
- `protect` lists paths that are put back to their original state before the check. Put the test folder here.
- Files in `hidden` are copied over the agent's work after it stops. Use the same layout as `repo`.
- `solution` holds only the files that change.

Keep the rules in the task's README complete. Hidden tests should only check things the README says. Run the dry run before any agent sees a new task.

## Known gaps

- Attempts run side by side, and each works in its own folder inside the system temp folder. The sandbox lets commands read and write anywhere in that temp folder. An agent that went looking could have seen another attempt's folder. In the published run it could also have seen the hidden tests there for the few seconds a check ran. The logs hold only each agent's final answer, so it cannot be shown that none looked. Since then the check runs on a copy in `bench/.check/`, which the sandbox does not let commands read. The work folders themselves are still in the temp folder.
- The Codex and Grok Build entries in `agents.mjs` were written from the docs and have never been run.
- The tasks are small and were written with the help of a Claude model.
