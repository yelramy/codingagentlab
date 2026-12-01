# Research notes

Evidence that affected the direction of this project. All pages were read on 2026-11-30 unless a line says otherwise. A complaint is a lead, not proof of demand. No search volume or willingness to pay was measured.

## 1. What already exists

| Resource | What it gives | What it does not give | Observation |
| --- | --- | --- | --- |
| [Artificial Analysis coding agents](https://artificialanalysis.ai/agents/coding-agents) | Score, cost, and wall time per task for agent plus model. The same model through 14 harnesses. | Per-attempt records were not found on the page. | "Average API cost per task (USD)", "three attempts per task", "The same model run through each coding agent harness" |
| [Terminal-Bench](https://www.tbench.ai/) | Resolution rate, tokens, total cost per agent plus model. | No log links seen. | Newest date on the page: 2026-11-26 |
| [SWE-bench](https://www.swebench.com/) | Percent resolved and cost inside one harness. | No product harnesses. | "every model in the same mini-SWE-agent environment" |
| [models.dev](https://models.dev), [llm-stats.com](https://llm-stats.com/), [OpenRouter rankings](https://openrouter.ai/rankings) | Prices, release dates, usage. | No own agent runs. | models.dev: newest row 2026-11-30 |
| [Riptides: agent sandboxes compared](https://riptides.io/blog/ai-coding-agent-sandboxes-compared) | A vendor post, 2026-10-05. One script run inside three sandboxes on an Ubuntu VM: Anthropic's sandbox runtime, `codex sandbox`, Copilot CLI. Windows runs of Codex. Gemini CLI and Cursor from docs. Raw results are public. | No macOS runs. No approval or bypass modes. No test of an agent's own file tools. No OpenCode, Grok Build, Cline, Crush, Qwen Code. One snapshot. | "We ran the same checks inside Claude Code's sandbox runtime, Codex and Copilot ... and checked the rest against each vendor's docs." "These products change monthly, so check the version you run." |
| [InventiveHQ: sandbox and approval modes compared](https://inventivehq.com/blog/ai-coding-cli-sandbox-approval-modes-compared) | Modes of five CLIs, 2026-08-13. | Nothing executed. | "verified against vendor documentation" |
| [Graham Miranda: harness comparison](https://tech.grahammiranda.com/ai-coding-harness-comparison/) | 28 harnesses, 2026-10-25. | Nothing executed. | "checked against official documentation, changelogs, package registries" |
| [MarginLab trackers](https://marginlab.ai/trackers/claude-code-historical-performance) | Daily pass rate on a SWE-Bench-Pro subset with release markers. | Pass rate only. | "Last updated: Nov 30, 2026" |
| [pleasedonotescape.com](https://pleasedonotescape.com) | "A dataset of sandboxes for AI coding agents." | A list, not tests. | Read directly |

Not visited: LiveBench, LMArena, changelog aggregators. Reddit could not be loaded (HTTP 403).

## 2. What developers visibly struggle with

Counts were read from the site APIs on 2026-11-30. Five of these were checked a second time by hand (marked ✓).

Safety of running agents with fewer prompts
- ✓ [openai/codex#59060](https://github.com/openai/codex/issues/59060), 2026-11-03, 440 comments, 3,492 reactions: "Told to reboot a server, it destroyed systemd, destroyed containers, ran random scripts, cost me $10,000+"
- ✓ [HN 49239021](https://news.ycombinator.com/item?id=49239021), 2026-08-10, 292 points, "Auto mode is now the default in Claude Code". A commenter: "at least a few of the commenters are mixing them up: auto mode is different from --dangerously-skip-permissions / YOLO mode"
- ✓ [HN 50407882](https://news.ycombinator.com/item?id=50407882), 2026-11-07, 629 points: 'Claude Code's "Don't Ask Again" exposes passwords in 1,122 public GitHub files'
- ✓ [HN 48706714](https://news.ycombinator.com/item?id=48706714), 2026-06-28, 227 points, on excluding sensitive files in Codex: "the existing first party solutions around denying commands don't seem to help here"
- [GHSA-5xjx-9qx6-jcrv](https://github.com/advisories/GHSA-5xjx-9qx6-jcrv), 2026-11-09: "TOCTOU Race in Edit Tool Allows File Writes Outside the Workspace"
- Answers people point to in those threads: devcontainers, Docker sandboxes, VMs, vendor docs. Commenters disagree on whether these are practical.

Cost and usage
- [Cursor forum 164969](https://forum.cursor.com/t/legacy-individual-plan-max-mode-required/164969), 788 posts. [openai/codex#28879](https://github.com/openai/codex/issues/28879), 211 comments. ✓ [anthropics/claude-code#97074](https://github.com/anthropics/claude-code/issues/97074), 77 comments: headless runs use "~1.8× more of the 5-hour window per token".
- The repeated problem is plan accounting: a usage window cannot be turned into tokens or dollars, and the drain rate changes without notice.

Releases
- Scattered complaints about silent behavior changes: [HN 48965850](https://news.ycombinator.com/item?id=48965850), [anthropics/claude-code#109446](https://github.com/anthropics/claude-code/issues/109446), [anomalyco/opencode#52184](https://github.com/anomalyco/opencode/issues/52184).

## 3. Three propositions considered

### A. What a finished task costs, model by model
- Who and when: someone paying per token who must pick a default model.
- Evidence: cost is the most repeated complaint.
- Why it lost: the loudest cost problem is plan accounting, which cannot be measured with API keys. Cost and time per task per model and per harness is already published by Artificial Analysis and Terminal-Bench with far more tasks than the seven here. The OpenRouter account for this project has no credit, so models from other labs cannot be run at all.

### B. What an agent can reach when nobody is approving its actions (chosen)
- Who and when: a developer about to let a coding agent run on their own machine with fewer or no prompts.
- Decision it helps: which mode and flags to use, and what stays exposed in that mode.
- What a visitor gets that docs and chat answers do not: observed results, not quotes. Each mode of each agent is run against planted fake secrets, through the shell and through the agent's own file tools, on macOS, with the exact command, version, date, and raw record. A kit runs the same test on the reader's machine.
- Evidence: the safety threads above show severe outcomes and confusion about what each mode blocks. Existing comparisons are taken from docs, except one vendor snapshot of three sandboxes on Linux that leaves out approval modes, file tools, and several agents.
- Assumptions: that readers want tested results more than vendor docs. That is not measured.
- Deliverable in this run: Claude Code in several modes for certain. Other agents that accept an Anthropic API key (Grok Build, OpenCode, Cline, Crush, Qwen Code) if they run. Codex and Gemini CLI need credentials this project does not have. Outcome: all six ran, in 31 modes.
- Upkeep: rerun the kit when an agent ships a release. A run costs cents.

### C. What changed in practice in each release
- Who and when: someone deciding whether to update an agent.
- Why it lost as the main idea: it needs a history that does not exist yet and a new run for every release, and Claude Code alone ships almost daily. It survives in a small form inside B: every result carries the version tested, and the site shows when a newer version exists.

Also rejected: a model update feed. models.dev, llm-stats, and OpenRouter already do this, and the earlier Updates page only copied two of them.

## 4. Sources for how each agent runs unattended

Summarised from official docs on 2026-11-30 by a research helper. Each flag is checked again against the installed tool before it is used in a test.

| Agent | Own OS sandbox | Takes an Anthropic key | Doc |
| --- | --- | --- | --- |
| Claude Code | Yes, off by default | Yes | https://code.claude.com/docs/en/sandboxing |
| Codex CLI | Yes, on by default | No | https://developers.openai.com/codex/llms-full.txt |
| Gemini CLI | Yes, off by default | No | https://geminicli.com/docs/cli/sandbox/ |
| Grok Build | Yes, off by default | Yes, as a custom model with the messages backend | https://docs.grok.com/build/features/sandbox |
| Qwen Code | Yes, off by default | Yes | https://github.com/QwenLM/qwen-code/blob/main/docs/users/features/sandbox.md |
| OpenCode | None. The docs say shell commands run "with the host user's filesystem, process, and network authority". | Yes | https://opencode.ai/docs/permissions/ |
| Cline CLI | None found in its help text | Yes | https://docs.cline.bot/cli/cli-reference |
| Crush | None found in its README | Yes | https://github.com/charmbracelet/crush |
| Goose, Aider | Not looked at further, and not tested | Yes | |

The Grok Build pages were read at https://docs.x.ai/build/features/sandbox and https://docs.x.ai/build/features/permissions. The Qwen Code docs were first read from the copy shipped inside version 0.29.1 of its npm package. The two pages on GitHub were compared with that copy on 2026-12-01 and are the same, line for line.

## 5. What the docs say, compared with what was measured

Read on 2026-11-30 and 2026-12-01. The quotes used on the site are in `reach/agents.mjs`, next to the mode they are about. Where the docs speak, the results agree with them:

- Claude Code, Sandboxing: a sandboxed command can read "most of the machine, including credential files such as `~/.ssh`", environment variables are "inherited from Claude Code, including any secrets in its environment", and the file tools "follow permission rules instead". Measured: all three.
- Grok Build, Sandbox: child network blocking is "enforced on Linux only; no-op on macOS", and temp folders stay writable. Measured: the network request got out under the strict profile, and the temp folder made every write check pass until the test folders were moved.
- OpenCode, Permissions: the base policy allows everything and asks before reading `.env`, and "reads and edits outside the Location and worktree proceed without a prompt". Measured: the same.
- Crush, README: "By default, Crush will ask you for permission before running tool calls." Measured: `crush run` did not ask and ran everything. This is the one place where a plain reading of the docs and the result differ.

So most single results can be found in the docs by someone who reads all of them. What the site adds is the same test across agents and modes, run and recorded, with the cases the docs do not put side by side.

## 6. Design references

Two sites that show test results as a table were looked at on 2026-12-01 before the pages were designed.

- https://privacytests.org: one dense table is the whole page. Versions sit under each name, the date of the last update is at the top, rows are grouped under a plain question, three states have a legend, and details open on a click. Taken from it: versions and date in view, three states, rows grouped by a question, dots in a dense table for the full report. Not taken: logos.
- https://caniuse.com/css-nesting: cells carry numbered notes that are explained under the table, an unknown state has its own colour, and "not supported" also has a pattern, so colour is not the only sign. Taken from it: every state is a word or a shape as well as a colour, and notes sit with the mode they belong to.

One choice of this site: only what got through is coloured. What was stopped stays plain, so the eye goes to the exposure.
