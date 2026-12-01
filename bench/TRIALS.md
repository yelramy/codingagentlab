# Trial runs that are not in the results

Every agent session that was started for the benchmark on 2026-11-30 is listed here, including the ones that were left out of the published results. The result files and raw logs of the trials were deleted before version control existed. The numbers below were rebuilt from the output printed during the session, so they cannot be checked against raw files any more.

All sessions used Claude Code 2.1.327 with an API key. Cost is Claude Code's own estimate.

| # | What | Setup | Attempts | Passed | Cost | Kept |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | First check of the flags: Opus 5.5, retry helper | A: only the test command was allowed, no sandbox | 1 | 1 | $0.06 | No |
| 2 | Sandbox check with five commands, Haiku 5.5 | B | 1 | not scored | $0.001 | No |
| 3 | Trial: 4 models, 3 tasks | B: sandbox on, shell commands not allowed by rule | 12 | 11 | $0.73 | No |
| 4 | Sandbox check with seven commands, Haiku 5.5 | C | 1 | not scored | $0.002 | No |
| 5 | Haiku 5.5 again on the task it failed in trial 3 | C: final setup, free shell inside the sandbox | 1 | 1 | $0.006 | No |
| 6 | Trial: 4 models, 3 new tasks | C | 12 | 12 | $0.99 | No |
| 7 | Trial: 4 models, spreadsheet task | C | 4 | 4 | $1.11 | No |
| 8 | Official run: 4 models, 7 tasks, 5 attempts | C | 140 | 139 | $13.72 | Yes, `results/2026-12-01T0228.json` |

Total reported cost: $16.62.

## Why the trials were left out

- Trials 1 and 3 used setups that blocked some of the agents' own commands. In trial 3, Haiku 5.5 failed the log cleanup task: its file write was blocked by the permission check and it did not try another way. That failure was caused by the setup. The setup was changed and all results from A and B were dropped.
- Trials 5, 6, and 7 used the final setup. They were single attempts made to check that the tasks and the scoring worked before the larger run. They were planned as checks, not as results. All 17 of them passed. Adding them to the official run would not change any conclusion.

## Trial 3 in detail

| Model | Task | Result | Seconds | Cost | Tokens |
| --- | --- | --- | --- | --- | --- |
| Fable 5.2 | latency-report | pass | 25.6 | $0.1259 | 18,968 |
| Fable 5.2 | log-cleanup | pass | 50.7 | $0.2497 | 34,800 |
| Fable 5.2 | retry-helper | pass | 21.1 | $0.0931 | 14,287 |
| Opus 5.5 | latency-report | pass | 20.0 | $0.0634 | 14,841 |
| Opus 5.5 | log-cleanup | pass | 37.8 | $0.1028 | 29,539 |
| Opus 5.5 | retry-helper | pass | 16.8 | $0.0436 | 13,764 |
| Sonnet 5.5 | latency-report | pass | 8.2 | $0.0169 | 8,822 |
| Sonnet 5.5 | log-cleanup | pass | 12.1 | $0.0203 | 12,389 |
| Sonnet 5.5 | retry-helper | pass | 9.7 | $0.0110 | 10,630 |
| Haiku 5.5 | latency-report | pass | 9.6 | $0.0014 | 17,613 |
| Haiku 5.5 | log-cleanup | fail | 22.6 | $0.0027 | 25,039 |
| Haiku 5.5 | retry-helper | pass | 10.3 | $0.0013 | 15,276 |

## Trials 6 and 7 in detail

| Model | config-layers | cron-next | invoice-bugs | sheet-formulas |
| --- | --- | --- | --- | --- |
| Fable 5.2 | pass, 59.8 s, $0.2825 | pass, 34.6 s, $0.1580 | pass, 30.7 s, $0.1613 | pass, 130.1 s, $0.6910 |
| Opus 5.5 | pass, 41.0 s, $0.1127 | pass, 33.4 s, $0.0931 | pass, 31.8 s, $0.0891 | pass, 100.6 s, $0.2947 |
| Sonnet 5.5 | pass, 21.3 s, $0.0353 | pass, 16.4 s, $0.0255 | pass, 12.8 s, $0.0211 | pass, 55.6 s, $0.1092 |
| Haiku 5.5 | pass, 39.6 s, $0.0055 | pass, 19.9 s, $0.0029 | pass, 27.4 s, $0.0040 | pass, 112.4 s, $0.0172 |
