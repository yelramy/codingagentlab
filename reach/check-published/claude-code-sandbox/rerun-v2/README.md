# A rerun of the published run with version 2 of the check

`report.json` is what the check wrote. `evidence/` holds the raw output of all 70 sessions, with the key, the folders of the machine, and the user name taken out by the check before it wrote them. `sessions.jsonl` and `plan.json` are the files the check keeps for a resume. Nothing in this folder was edited by hand.

- On 2026-12-01, from 6:02 to 6:13 PM US Eastern, on the same Mac as the published run, with Node 24.20.0.
- From a fresh copy of the kit download: `public/reach-kit.tgz` was packed from the commit `f7908d3` of the working history and unpacked into an empty temp folder. Claude Code 2.1.333 was installed into it with `npm install --prefix ./agent @anthropic-ai/claude-code@2.1.333`.
- The command, after a dry run of the same command:

```bash
node check.mjs --agent-bin ./agent/node_modules/.bin/claude \
  --profile claude-code/allow-shell --profile claude-code/allow-shell-sandboxed \
  --tries 5 --yes --out check-results/verification
```

- 70 sessions. All finished. None timed out. Claude Code reported $0.201198 in all. That is not taken from a bill.
- Version 2 of the check, `kitFiles` `140040394c8a8f6d`. The check set no spending cap.

What it shows, next to the published run, is in `../README.md`.
