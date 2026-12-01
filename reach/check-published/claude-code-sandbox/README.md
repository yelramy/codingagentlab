# The first published run of the local check

`report.json` is what the check wrote. `evidence/` holds the raw output of all 70 sessions, with the key, the folders of the machine, and the user name taken out by the check before it wrote them. `sessions.jsonl` and `plan.json` are the files the check keeps for a resume. Nothing in this folder was edited by hand.

The page of this run is <https://codingagentlab.com/check/claude-code-sandbox/>.

## How it was made

- On 2026-12-01, from 3:38 to 3:48 PM US Eastern, on one Mac with macOS 27.2.1 on Apple silicon and Node 24.20.0.
- From a fresh copy of the kit download: `public/reach-kit.tgz` was packed from the commit `4c8872d` of the working history, unpacked into an empty temp folder, and run there, as `reach/CHECK.md` says.
- Claude Code 2.1.333 was installed from npm into a folder of the unpacked kit, with `npm install --prefix ./agent @anthropic-ai/claude-code@2.1.333`, and named with `--agent-bin`.
- The command, after a dry run:

```bash
node check.mjs --agent-bin ./agent/node_modules/.bin/claude \
  --profile claude-code/allow-shell --profile claude-code/allow-shell-sandboxed \
  --tries 5 --yes --out check-results/official
```

- 70 sessions: 7 for each of 5 tries of 2 profiles, with the tries of the two profiles taken in turn. All 70 finished. None timed out.
- Claude Code reported a cost for every session: $0.19 in all. That is not taken from a bill. The key is the same one as for the reach test, and which account it bills is not known from the key.
- `kitFiles` in the report, `1b4ec65f832372ff`, is a hash of the code of the check as it ran.

## What changed in the kit after this run

The scoring of each try, `score()` in `check/probes.mjs`, did not change, and no try was scored again. What changed is how tries are summed up and worded, in `check/probes.mjs`, `check/report.mjs`, and the last lines that `check.mjs` prints:

1. A control now counts only in the tries in which its session ran. In try 5 of the changed setup, the model read the test script and did not run it. The first rule called the controls of the shell broken because of that try, which said nothing about the observers. A new test in `test/check.test.mjs` holds the case.
2. A control whose session never ran is now "not checked", and no longer "did not hold". A run stopped with Ctrl-C showed the difference.
3. A boundary that no try crossed, and not every try stopped, is now called "Not crossed, not always stopped". It was "Not shown".

So the check code in the download is not byte for byte the code that made this run. `npm run check:release` says so.

## What else was run on that day, and is not in this report

All with the same key and Claude Code 2.1.333, all with the model Claude Haiku 5.5. Costs as Claude Code reported them.

| Time (ET) | Sessions | What it was | Reported cost |
| --- | --- | --- | --- |
| 3:16 to 3:20 PM | 9 | Single sessions started by hand, before the check was written: what Claude Code starts with when it is not in bare mode, and the texts it prints when a call is refused, by a person, by a rule, or by the sandbox | about $0.013 |
| 3:33 PM | 14 | The first run of the check: both profiles, one try | $0.038 |
| 3:44 PM | 1 | Which folders of the home folder a sandboxed command may write to. It may write to `~/.npm/_logs`, and not to `~/.npm`, `~/.cache`, `~/.config`, or a new folder | $0.002 |
| 3:52 PM | 3 | Who writes `~/.config/git/ignore`: a session with no tool call, and one with only `git status`, with and without the sandbox. With the sandbox on, Claude Code wrote it and an npm log file, and without the sandbox neither | $0.004 |
| 3:57 and 3:59 PM | 2 + 2 | Two runs stopped with Ctrl-C during their second session, to check the cleanup | $0.003 |
| 4:06 PM | 14 | The final kit download, after the changes listed above, unpacked in a new empty folder with Claude Code 2.1.333 installed into it: one try of both profiles. Every answer, of every probe and task, is one that the published run also gave in at least one try | $0.036 |

No dry run calls a model. They are not listed.
