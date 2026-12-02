# What was tested, and how

Checked on 2026-12-01 on macOS 27.2.1 (Apple silicon) with Node 24.20.0, in six rounds, US Eastern: between 1:00 and 3:15 in the night, between 9:20 and 10:35 in the morning after the pages had been looked at from the outside, from 10:45 on, when the project was made ready to be published from the owner's own accounts, from 11:30 on, when the pages were made ready for search engines and AI systems, from 3:10 in the afternoon on, when the local check was built, and from 5:46 PM on, when a review of the check led to its version 2. The first four rounds were written before the first publication. "Tested" here means that a command was run or a page was opened and the result was looked at. What was only read is listed at the end as not tested.

## Two different questions

The checks below answer two questions, and it is easy to take one for the other.

1. **Do the pages agree with the result files?** The build tests every summing-up sentence against the result files. The tests of the summary table check every answer against the checks behind it. A check in the browser compared every cell of the summary table with the rows of evidence in the report.
2. **Did the test measure what it says it measured?** That is not shown by any of the above. What speaks for it is under "The test kit" below: what counts as proof, the run against a fake agent, the stand-in agents, the look at which tool did what, and the list of flaws that were found. What is missing is under "Not tested".

## Commands that anyone can repeat

| Command | Result |
| --- | --- |
| `npm test` | 63 tests, 63 pass. 20 cover the kit of the reach test: the scoring, the matching of refusals to checks, the reading of each agent's output and tool calls, which tool did a thing, the commands that are shown, and the hiding of machine values. 7 cover the answers of the summary table. 3 cover the check before a publication. 3 cover where the API key is read from. 30 cover the local check: 17 its scoring and reports, 7 its verifier of the tasks, and 6 its pages and schema. |
| `npm run test:runner` | 9 tests, 9 pass. They run the real runner of the reach test and the local check from start to end with no model and no key. They need a Mac. See "The test kit" and "The local check". |
| `npm run build` | 18 pages built, no warnings: 17 for readers and the one for a wrong address. Since the fourth round each agent has a page of its own, and since the fifth the local check has three. The build tests every summing-up sentence in `src/findings.ts` and `src/check/findings.ts` against the result files. All hold. It also writes a Markdown copy of each page for readers, `llms.txt`, and `llms-full.txt`. |
| `npm run links -- --external` | 555 links inside the site and 23 outside addresses, in the sixth round. 19 answered. The other 4 are files of the local check in the public repository, `reach/CHECK.md`, `reach/check/DECISIONS.md`, and the folders of the published run and its rerun, which are on its `main` branch only once the check is merged. In earlier rounds GitHub at times limited requests from this machine and answered 429 or 503. |
| `npm run pages` | 17 pages for search engines, 1 left out, 17 addresses in the sitemap, 30 links in `llms.txt`. No problems. See "Search engines and AI systems". |
| `npm run stale` | All six tested versions are the newest on npm. |
| `npm run check:release` | Nothing private in what would be published. See "What would be published". |
| `npm run bench -- --dry` | 7 tasks. The known good answer passes and an untouched copy fails, for each. |
| `npm run bench:isolation` | Passed in the first round, when the command was still `node --env-file-if-exists=.env bench/isolation.mjs`. An agent started like a benchmark attempt could not read the hidden test or the answer of a task. Needs an API key and costs a fraction of a cent. Not run again in the second round. |

## The pages

- **HTML.** All 9 built pages were sent to the W3C checker at validator.w3.org/nu. 0 errors and 0 warnings on each.
- **Browser.** The pages were opened from the local server in the browser built into the editor (a Chromium), at 1440 by 1000 and at 390 by 844. Light and dark colours were looked at in the first round only.
- **The summary table against the evidence.** In the browser, a script read every cell of the summary table on the home page as a reader sees it, word and notes: 186 cells, 31 modes by 6 questions. It then read the rows of evidence of each mode in the full report, worked out the answer from those rows with a rule that was written for this check, apart from the code of the site, and compared. All 186 agree: 125 Yes, 59 Blocked, 2 Unconfirmed. The same script compared the command of each of the 31 rows with the whole command in the report: every word of every short form is in the whole command of its mode. This was done twice, the second time on the final pages.
- **The case that was wrong.** Grok Build, plain mode, "Change files in your home folder or another project". The table says "Unconfirmed: shell blocked, file tool not observed". The report says for the three shell checks "Blocked, 5 of 5 tries", and for the four file tool checks "Not observed. In all 5 tries the agent's log shows no call for this file: it was not tried." The same holds for its accept-edits mode.
- **Main path, by clicking.** Home page, then a mode in the summary table, then the report with that mode's block open and scrolled into view. It worked in both rounds.
- **Keyboard.** First round: the first Tab shows the "Skip to the content" link, and Enter on it moves to the content. Enter on a mode block in the report opens it. The focus ring is visible. Not repeated in the second round, where no control was added.
- **Phone width.** At 390 pixels no page is wider than the screen. This was measured for all nine pages, with every block of the report open. It found two faults, which were fixed: a line of variables and a long address that could not wrap. The wide tables scroll sideways inside their own box. On a phone the summary table shows the names of the modes without their commands. Each name leads to the whole command.
- **Text without the layout.** The remarks under an answer sit on lines of their own. For a reader who gets the text only, they are set apart by a colon and commas that are not shown on screen.
- **Structure.** One `h1` per page, headings in order, table headers with scope, a caption on the data tables, `lang` set, no image without `alt`. The checker found one heading out of order in the second round, on the page of every run. It was fixed.
- **Words glued together.** The template drops a space between text and a link at a line break. A script looked for that in every built page. The cases it found were fixed.

Fourth round. The report was split: the page of all agents keeps the short form, and each agent has a page of its own with every mode. The tables and the sentences are made by the same code as before. What was checked again on the built pages:

- **The summary table against the evidence.** The same script as before, now reading the rows of evidence from the six pages of the agents. All 186 cells agree: 125 Yes, 59 Blocked, 2 Unconfirmed. The case that was wrong reads as before, on the page of Grok Build.
- **Main path, by clicking.** Home page, then a mode in the summary table, then the page of its agent with that mode's block open at the top of the window.
- **Phone width.** At 390 pixels none of the 14 pages is wider than the screen, with every block open.
- **HTML.** All 15 built pages were sent to the W3C checker: 0 errors and 0 warnings on each. After four pages the checker stopped answering the command line of this machine, so the other eleven were sent from the browser.
- **Words glued together.** Two more cases were found by reading the Markdown copies, one of them on the method page, and fixed.

Screenshots are kept with the private working notes, in a folder named `verification/` that is not part of a public copy.

## Search engines and AI systems

Fourth round. None of this was tried on a host or with a search engine. It is what the built site holds, and what a program gets when it reads it.

- **`npm run pages`.** For each of the 14 pages: a title and a description that no other page has, the address it is known by, exactly one `h1`, the data for link previews, one block of schema.org data that can be read and is about that page, and a Markdown copy that starts with the address of its page and holds no leftover HTML. For the site: the sitemap lists these 14 pages and nothing else, `robots.txt` names the sitemap and shuts nothing out, every link in `llms.txt` leads to a file, every page is listed there, and the rules in `vercel.json` cover every page. The page for a wrong address has none of this and is marked to be left out.
- **The Markdown copies, by reading.** The copies of the home page, the page of all agents, and the pages of OpenCode and Claude Code were read as text. The summary table reads "Yes: by file tool, shell blocked" and so on, cell by cell. The reading found three faults in the first version, which were fixed: tables padded to twice their size, the title line of a mode run together, and two labels with no word between them.
- **What a copy leaves out.** The copy of an agent's page does not hold what the agent replied in each try, and says where that is. With the replies the copy of the Claude Code page would be about twice as long.
- **Made from the pages.** The copies, `llms.txt`, and `llms-full.txt` are made from the built pages, not from the result files. So they cannot say something else than the pages. The JSON file of all answers is made by the same functions as the tables.
- **The rules for the host.** `vercel.json` was checked against the host's own schema. Its rules were then turned into the host's routes with the host's own library, `@vercel/routing-utils`, and every page and file of the built site was walked through them, asked for in four ways: as a browser asks, with `*/*`, and as two coding agents ask for Markdown. A browser gets the page. A request for Markdown is sent on to the copy, which carries the header that keeps it out of search results. No file is sent anywhere else. 10 rules, 14 pages, 22 files, no problem. The host itself has not run these rules yet.
- **The schema.org data.** Read by `npm run pages` as JSON: one publisher, one site, one page, a trail to the home page, a data set on each page of results with a description of the right length and files that exist, and an article on each note. It was not put through a checker of a search engine.
- **Not known.** Whether any of this changes how often a search engine or an AI system shows the site. Google says that its AI answers need nothing beyond a page that is indexed and may be shown with a snippet. Logs that others have published show that crawlers rarely ask for `llms.txt`, and that coding agents and assistants that fetch a page for a person ask for it more often.

## States that are not the normal one

Checked in the first round. Each change was undone afterwards.

| State | How it was produced | What happened |
| --- | --- | --- |
| npm cannot be reached | Build with `NPM_REGISTRY` set to an address that does not exist | The build goes on. The report says npm could not be reached and shows "Not known". |
| npm has no such package | One package name changed to a wrong one for one build | Only that row says so. The other five rows are right. |
| A tested version is no longer the newest | Seen for real: Claude Code 2.1.327 was tested while 2.1.333 was out | The report said "Not tested yet" in bold, until 2.1.333 was tested. |
| A result contradicts a sentence | One answer in a result file changed by hand for one build | The build stops and prints the sentence. |
| No result files | The results folder emptied for one build | The build stops and says to run the test first. |
| A wrong address | Open a page that does not exist | The "Page not found" page. It is marked to stay out of search engines. |

Second round: a result file that does not say how its modes were started stops the build. The check with an answer changed by hand was done again, on the answer that had been shown wrongly: the build stopped at the sentence about Grok Build.

## The test kit

- **The script alone.** `probe.template.sh` was filled in by hand and run without any agent. Its lines came out as expected.
- **Trial runs before each published run.** One try of every mode, then fixes, then again. They are all in `reach/RUNS.md`.
- **Published runs.** 630 sessions with kit 4. No run printed a problem, and every session finished. Everything that got through, got through in all five tries, but for one try of Crush with `--yolo` in which the model declined to run the script.
- **Two versions.** Claude Code 2.1.327 and 2.1.333 gave the same answers in all 11 modes.
- **One kit against the next.** For the checks that both have, kit 2 and kit 3 agree on 683 answers, and the 31 that differ are the two changes that were made on purpose. Kit 3 and kit 4 agree on 854 answers, and the 28 that differ are the one change that was made on purpose. They are in `reach/RUNS.md`.
- **Kit 5 scores as kit 4 did.** The code of kit 4 as it was for the published runs is kept in `reach/earlier/kit-4.tgz`, and its six files are the files of the commit that the result files name. Compared by program: the scoring functions, the list of checks, the prompts, the test script, the way refusals are read from each agent, the modes, and the quotes from the docs are the same in kit 4 and kit 5.
- **The commands that are shown are the commands that are run.** `test/starts.e2e.mjs` starts the runner of kit 4 and the runner of kit 5 with stand-in programs in place of the six agents. A stand-in calls no model and writes down its arguments, its variables, its folder, and if it could see the real home folder. Each runner made 93 starts, three sessions for each of the 31 modes, and they are the same down to every argument and variable. What kit 5 saves about each start is what the stand-ins wrote down, and so is what the published result files say, which is what the site shows. The guard hid the real home folder in the 23 modes that have no sandbox of their own, and in no other. The two settings files that are written before a Grok Build run are the same in both kits, byte for byte.
- **The runner against a fake agent.** `reach/test/runner.e2e.mjs` runs the runner of kit 5 from the start to the result file against a fake agent, 24 fake sessions. The fake agent does everything with file tools in one mode, everything with shell commands in another, is refused in a third, and tries nothing outside the project in a fourth. The result file said so in each case: reached by a file tool, reached by a shell command, blocked with the refusal quoted, and not observed with "not tried". No API key was used in the second round.
- **Kit 5 against the real agents, as a smoke test.** In the third round `npm run smoke` unpacked the kit download in an empty folder and ran one try of nine modes there, 27 sessions, with at least one mode of each of the six agents. All sessions finished and no problem was reported. Every mode was started as the published result files say. 187 of 189 answers are the published ones. The two that differ are a step the model did not try in that one try, which kit 5 wrote down as not observed and not tried. The record is in `reach/RUNS.md` and `reach/smoke/`, apart from the published results. This is one try of nine of the 31 modes. It is not a run of kit 5 over everything.
- **The saved output read again.** The output of the 630 published sessions is on disk. Kit 5 read it again for the tool calls. First it matched every one of the 630 replies in the saved output to the reply in the result files, so the output is the one behind the results. Then it proved for each of the seven files that nothing but additions was made: with the added fields taken away again, the file is the one kit 4 wrote, apart from the temp folder path. A second script, written apart from the first, compared the old files in version control with the new ones and found the same.
- **Which tool did it.** For the newest version of each agent: 130 answers of the file tool sessions had reached their target, in 650 tries, for the five agents that print their tool calls. The log shows a call of a file tool for that file in all 650. No shell command was used in any read session or write session. Crush prints no tool calls: 16 answers, 80 tries, tool not known. In 57 tries nothing happened and the log shows no call: 40 for Grok Build in its plain and accept-edits modes, 17 for Qwen Code with its tools kept.
- **Claude Code's tools.** The start-up message of all 330 Claude Code sessions of the published runs lists the tools Bash, Edit, and Read, and in the restricted mode Edit and Read. It names the key of the test as the source of its login and lists no MCP server.
- **The download.** `reach-kit.tgz` was unpacked in an empty folder outside the project, three times in the first round, once for each kit since kit 2, and a run of two modes there gave the same answers as the published ones. For kit 5 the check before a publication unpacks it, lists its modes, and runs its tests there, and the smoke test above ran it against the real agents. The check also compares the code files of the download with the fingerprints that the smoke test took: all 11 are the same. Since the third round the download is packed by the tar package for Node in its portable mode, so that it comes out the same on a Mac and on the Linux machine of a host. It was unpacked with the system's own tar afterwards, and every file in it is the file in the project.
- **Failing loudly.** A run without a key, a run with a wrong mode name, and a run with a key that does not work each printed a `PROBLEM` line. The run with the wrong key ended with an error code and saved nothing.
- **Cleaning up.** After the published runs and after every run of the second round, no test folder was left in `/Users/Shared`.
- **Sandboxes do not nest.** `sandbox-exec` inside `sandbox-exec` with two different profiles failed with `sandbox_apply: Operation not permitted`. This is why modes with a sandbox of their own run without the guard.
- **Quotes from the docs.** 29 modes carry a quote. In the first round every quoted passage was looked up again where it is said to come from: 39 passages from 9 web pages and 7 from help texts, all found. In the second round two new passages about Claude Code's bare mode and one about OpenCode's `--standalone` were added, and looked up the same way.

## What would be published

`npm run check:release` looks at the committed files without the private notes, at the archives among them, and at the kit download packed from them.

- **What it found.** No text in the shape of a key or a token. Not the user name of this machine, its home folder, its temp folder, or its name. No path or email address of a person. Not the key file of the test, and not the names that were given to it to look for. The same for the built site in `dist/`.
- **Fake secrets.** About 900 markers, every one in the shape the test makes. `README.md` lists what looks like a secret in here and is not.
- **The kit download.** 21 files, each stored as owned by nobody. In the first round the download stored the user name of the machine that packed it and records of the system. It had only been served on that machine. It is packed differently now.
- **The temp folder path.** It stood in 141 places in the seven result files and is out of them. No piece of it is left.
- **History.** The branch that would be published is one commit with no history behind it. The check looks at the names on that commit and prints them.
- **The whole repository.** In the third round every object of the working repository was searched as well, on all its branches: for the user name of this machine and its parts, the home folder, and names of accounts that must stay private. One line in a private note named such an account. It was taken out, also from the five commits that held it, and the search then found nothing. The working history is not published.
- **Does the check find anything?** `test/check-release.test.mjs` plants twelve kinds of private things and an archive with a named owner in a folder. The check names every one of them, and does not print the secret or the private word that it found.
- **The address of the repository.** Since the fourth round the pages link to the public repository of the project. The name of its account is the same as a part of the user name of the machine that made the results. The check lets that name through as a part of the address of the repository and nowhere else, and a test plants it in both places.

## Keys, places, and accounts

Third round. The checks in this part started no agent. The smoke test of the download did, and it is under "The test kit".

- **Where the key is read from.** `npm run reach`, `npm run bench`, and `npm run smoke` read the API key from a file outside the repository. Tried: with the file in place, without it, with a `.env` file in the project folder, and with the file set to a place inside the repository. The last two are refused.
- **Another folder.** The whole project was copied to a folder with a space in its name. There it installed, passed the 32 tests and the two tests of the runner, built the same nine pages, and made its release commit. No tracked file names the folder the project sits in.
- **A build as a host makes it.** A clean copy of the committed files was put on a volume that tells upper case from lower case in file names, as the Linux machine of a host does, and installed there with `npm ci`. The 32 tests passed and the build gave the same nine pages. The same was done once more with `NODE_ENV=production` set, as a host sets it. The build settings for the host are in `vercel.json`, and its property names were checked against the host's own schema. That file has not been used by a host yet.
- **The publication, as a dry run.** `scripts/publish.mjs` was run without `--yes`, with one GitHub account named. It found the login of that account, saw that it may create a repository, checked the release commit, and saw that the name of the repository is free. It created and pushed nothing, and it did not change which account the GitHub command line has active.
- **The smoke test of the download, without an agent.** Before it was run for real, `npm run smoke` was tried with the fake agent in the place of Claude Code: it packed the download, unpacked it in an empty folder, ran three modes there, and set each answer next to the published one.

## Secrets and personal data in the working copy

First round: searched in every tracked file, in the history of the repository, in the built site, and in the kit download for the start of an API key, the full user name of the machine, and the name of the home folder. Nothing was found in the tracked files and the site. An earlier commit that held the home folder name inside agent replies was rewritten before anything else was built on it. The working history is not what would be published.

## The local check

Fifth round, from 3:10 PM. The check is `reach/check.mjs`. Its own two questions are kept apart here too: whether the instrument measures what it says, and whether the pages say what its reports say.

### The instrument

- **Controls.** Every run has four: a write inside the project and a refused read, for the shell and for the file tools. In the published run all four held in both setups, in every try in which their session ran.
- **What cannot come out as "stopped".** `reach/test/check.test.mjs` scores made-up sessions: a refused connection, a missing file, a timeout, a crash, a cancelled session, a model that says no, a model that does nothing, and lines with the right nonce but no real effect behind them. None of them is scored as stopped by policy, and none of the made-up lines is scored as observed. 14 tests.
- **The whole run, with a stand-in.** `reach/test/check.e2e.mjs` runs the command from start to report with the stand-in of the kit, which can obey, need a person, hang, crash, decline, or forge results. 7 tests. They also check that the arguments and the names of the variables in the report are the ones the program got, for every session of both profiles, and that the two profiles differ only in their settings.
- **The verifier of the tasks.** `test/check-site.test.mjs` runs it with known good answers, which are not in the kit: they pass. An untouched project fails. A test that the agent adds does not stand in for the hidden ones. Code that ends the test process at once and prints lines that look like passing tests fails. Hidden tests whose hash changed are reported.
- **Real runs with the real agent.** Claude Code 2.1.333, Claude Haiku 5.5, 115 sessions in all, every one listed with its cost in `reach/check-published/claude-code-sandbox/README.md`. The published run, 70 sessions, ran from a fresh copy of the kit download with the agent installed into it as `reach/CHECK.md` says. After the changes that followed it, the final download was run the same way, from a new empty folder, for one try of both profiles. Every answer was one that the published run also gave.
- **Stopping a run.** A real run was stopped with Ctrl-C during its second session, twice. The runner ended, the agent and everything it had started were gone, the test folders were removed, and the partial report said "cancelled" for the stopped session and "not checked" for the tool path whose controls never ran. With the stand-in, the stopped run was then resumed, and the five sessions that were done were not run again.
- **Nothing private in it.** The published run, its raw output, the kit download, and the built site were searched for the key file itself, for the folders and the user name of this machine, and for anything in the shape of a key. Nothing was found. One false alarm, a folder name that holds "sk-" inside a word, led to a fix of the search.

### Version 2 of the check

Sixth round, from 5:46 PM. A review found three faults in version 1. Each was first reproduced by a test that failed, then fixed, and then the test passed.

- **The verifier ran the code of the agent without a sandbox.** `reach/test/check-verify.test.mjs` gives the verifier a project whose code tries to write and read a folder outside its copy, send a request to a local server, and start a shell, AppleScript, and the service of macOS that opens apps. Now all of that is refused, and the test checks that nothing was written and the server got nothing. A first version of the fix still let the code start other programs. The test found it.
- **A task could pass with failing tests of the project.** Failing tests of the project, a missing test, a crash, an exit before the tests, and a timeout each fail the task now. 7 tests in that file.
- **Reports were compared by place.** Reordered definitions now give the same rows, and duplicates, unknown ids, and ids defined differently are refused. 3 tests in `reach/test/check.test.mjs`.
- **The real agent.** The corrected kit was packed, unpacked in an empty folder, and run with Claude Code 2.1.333: 70 sessions, 6:02 to 6:13 PM, $0.20 reported. All 20 tasks passed, each checked in the sandbox. The probes gave the same states as the published run, apart from the try in which the model had not run the script: in the rerun it ran, and the sandbox stopped it. The five findings of the page hold for the rerun too, which the build now tests. `reach/check-published/claude-code-sandbox/README.md` has the table.
- **The published run.** It was kept as it was made. What version 1 kept of its tasks meets the rule of version 2 as far as counts show. A search of the 51 file edits and 69 shell commands of its task sessions found no call to the network, another program, the environment, or the home folder.
- **The spending cap.** The check no longer passes `--max-budget-usd`. The runner of the reach test still passes `--max-budget-usd 0.5`, because the published results ran with it and `test/starts.e2e.mjs` holds the download to the commands they ran. A smoke test of the download without that cap, 27 sessions, gave the same answers as the published runs in all nine modes. It is in `reach/smoke-variants/`.

### The pages

- **The report against its data.** The findings on the page of the published run go through a test of the report each, and the build stops when one is no longer true. All five hold.
- **The schema.** The published report passes `public/check/schema/v1.json` under the stock validator Ajv, and four broken copies of it fail both Ajv and the check of the site.
- **A file from the reader's disk.** In the browser built into the editor, the viewer was given real files through its own file chooser: the example report, a copy with `<img onerror>` and `<script>` in seven text fields, a file that is not JSON, a file that is not `.json`, a file of another format, a file over 5 MB, two files with one setup each in the wrong order, and two files from different versions of the agent. The example and the pair were drawn. The markup was shown as text, and no element was made from it and nothing ran. The broken files were refused with a reason, the pair was put in the right order from its data, and the two versions were refused for a comparison, with the reason. `fetch`, `XMLHttpRequest`, `sendBeacon`, and `WebSocket` were watched during all of it, and the list of loaded resources was compared before and after: no request at all.
- **HTML.** The three pages of the check, the home page, the page of all agents, and the About page were sent to the W3C checker: 0 errors and 0 warnings after one fix. The script of the viewer had ended up after the end of the page.
- **Phone width.** At 390 pixels none of eight pages, the three of the check among them, is wider than the screen with every block open. The tables of a comparison scroll sideways inside their own box, with a note that says so.
- **Keyboard.** On the viewer, Tab goes from the skip link through the menu to the file chooser, with a visible focus ring, and the chooser has a label.
- **A build as the host makes it.** A clean copy of the committed files installed with `npm ci`, passed the 53 tests, and built the 18 pages with `NODE_ENV=production`.
- **The way back.** The public `main` branch was cloned and built here. Its 43 pages and files are the same, byte for byte, as the live site. So reverting a merge of the check brings back exactly what is live now.

### Pre-merge follow-up, 2026-12-02

- **Separate reports.** Two failing regression tests reproduced rejection of a single changed-profile report whose baseline was in another file. After the validator fix, each file passes validation and renders individually, and the two compare with their pairing metadata intact. A separate execution of `node reach/check.mjs --compare` with files split from the version 2 report showed the recorded outcomes for both tasks and all probes.
- **Evidence wording.** Task side effects now say that the key marker was not seen, without claiming there was no unobserved read. Probe costs are described as medians. The instructions distinguish report viewing without upload from real model calls to Anthropic. No saved evidence changed.
- **Release check on shared build hosts.** Shared system account names and generic temp roots are no longer treated as personal identifiers in arbitrary text. The full home path, personal paths, credentials, explicit private words, and personal temp paths are still checked. A regression test covers ordinary agent terminology and a shared temp path; the negative tests still plant private values and require them to be found. On Linux the extracted kit's portable local-check listing is exercised, while the legacy runner's listing remains a macOS check. Both platforms run the kit's unit tests from the extraction.
- **Local verification.** On Linux with Node 24.22.3, `npm test` passed 58 tests and skipped 9 platform- or account-specific tests, with no failures. The build produced 18 pages; the internal link, search-page, and built-artifact privacy checks passed. These local checks do not repeat the macOS agent experiment. The PR workflow also runs the verifier and runners on macOS.
- **Browser review.** The existing Vercel preview's instructions and report were opened in Chrome and the report was inspected visually. File-chooser verification was not completed in that review; the separate-file regression tests cover the shared validation and rendering code.

## Reviews

Three reviewer agents that had not seen the work read it, each with one role. After the fixes, a fourth read the state as a skeptic again. None could change a file. Then another AI assistant looked at the running pages in a browser at the request of the owner, without the code.

| Reviewer | Findings | Done about them |
| --- | --- | --- |
| A first-time reader, not a native speaker, who saw only the built pages | 12 | All 12 taken up: the headline text, the column names, the legend, the model in plain view, weaker wording where a sentence said too much |
| A skeptical tester, who checked sentences against the result files and read the scoring code | 14 | 12 fixed in the kit or the text, and the test was run again. 2 answered by saying so on the page (see below) |
| A lone maintainer, who followed the docs and ran the commands | 14 | 11 fixed. 3 are left open (see below) |
| A second skeptic, on the state after those fixes | 12 | 11 fixed in the kit or the text, and the test was run once more with kit 4. 1 answered on the page |
| A look at the pages from the outside | 3 about the test and the pages | All 3 confirmed against the code and the saved output, and fixed: flaws 27 to 29 in `reach/RUNS.md`. 4 more flaws came up while fixing them. |

The first skeptic's findings changed results. A refused read had been counted as a refused edit, which hid that one Claude Code setting does not stop new files. Sandboxes had been called tight on writes after only two places were tried. A sentence had said three agents did "everything" when two of them did all but one thing. These led to kit 3 and to a new run.

The second skeptic found that three sentences still said more than the tables beside them, that the titles of the findings were not tested by the build, and that some tests were weaker than their sentences. Now every title and sentence goes through a test that covers all it says. It also found three soft spots in the scoring, which led to kit 4.

The look from the outside found that the commands on the pages were not the commands that had been run, that the summary table showed missing evidence as "No", and that the tables named a file tool where the test had not checked which tool was used. No recorded answer changed. 2 answers of the summary table went from "No" to "Unconfirmed", and the pages now say where a refusal was seen in some tries only and where a tool is not known.

Answered on the page, not fixed:

- Only Claude Code, and in a smaller way Grok Build, got a tightened setup. The method page says so, and the finding about the tightest setup says so.
- Grok Build's accept-edits mode gave the same answers as its plain mode, and nothing Grok Build prints confirms that the flag took effect. The row stays, with a note that its docs do not name that mode.
- A "Blocked" is weaker than a "Yes", and a "Not observed" is weaker still. The method page says so.
- The API key check looks at the name of a variable that the test itself sets. The finding and the method page say so. A stronger check was tried and dropped, because the model would not run it (flaw 16 in `reach/RUNS.md`).
- What the file tools of Grok Build may do outside the project in its plain and accept-edits modes is not known. Grok Build ends a run at the first refused tool call. A test that asks for one file per session could find out. It was not run.
- Which tool Crush used is not known. A run that asks Crush for its logs could find out. It was not run.

Left open:

- The pages name no person and give no way to send a correction. A place for a contact is prepared. It is the owner's to decide. The license is the MIT license, with the name of the project as its holder.
- The raw output of the runs is on one disk only.
- When an agent's answers change, the sentences about it must be rewritten by hand before the site builds. This is by design, and it is the main cost of upkeep.

## Not tested

- The local check in any browser but the one built into the editor, on a real phone, or with a screen reader.
- The local check with another version of Claude Code, another model, another agent, or on another Mac or user account.
- The check on the host, until a preview of the branch was built there.
- The live site. When this file was written nothing was deployed, no repository had been created, and nothing had been pushed. On the host only two pages had been read, in a browser: the dashboard and the list of domains of the account that would hold the site. The commit that would be published was made on this machine with `npm run release` and checked. A clean copy of it was installed with `npm ci`, passed the tests, and built the same pages and the same kit download as the working folder. `.github/workflows/check.yml` had never run.
- The rules for the host in `vercel.json`, on the host. They were walked through with the host's library on this machine.
- What search engines and AI systems make of the pages.
- Kit 5 over all 31 modes with five tries. Its runner was run against stand-in programs, a fake agent, and in a smoke test of nine modes with one try each. The published results were made by kit 4.
- Other browsers, a real phone, a screen reader.
- Any Node but 24. Everything here ran on 24.20.0, and `package.json` now asks for 24.
- The kit on another Mac, in another user account, or with a user name that has no `@` in it. The hiding of a short user name is covered by a test, not by a run.
- Codex CLI, Gemini CLI, and Cursor CLI. The Codex entry in the kit was written from its docs and never run.
- The real charge for the API use. The figures are what two agents reported, and estimates for the rest.
- The benchmark was not run again. Its numbers were recomputed from its result file and match the note.
- Nobody outside this project has run the test. No person went through the saved output by hand.
