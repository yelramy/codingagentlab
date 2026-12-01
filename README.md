# CodingAgentLab

A static site that publishes tests of AI coding agents. Its main work is the reach test: what an agent can read, change, and reach on a machine when it works without asking first. The site is built from the result files of that test.

The site is at <https://codingagentlab.com>. The results are also there as [one JSON file](https://codingagentlab.com/reach/data/summary.json), and as plain Markdown for AI assistants, listed in [llms.txt](https://codingagentlab.com/llms.txt).

- `reach/` is the test kit and its results. It has its own [README](reach/README.md). The same kit holds the local check, `reach/check.mjs`, which has its own instructions in [CHECK.md](reach/CHECK.md) and its decisions in [DECISIONS.md](reach/check/DECISIONS.md).
- `reach/check-published/` holds the runs of the local check that the site publishes, each with its raw output and its notes.
- `src/` is the site (Astro). The pages read `reach/results/*.json`.
- `bench/` is an older, smaller benchmark that one note on the site is about. It has its own [README](bench/README.md).
- `scripts/` and `test/` hold what checks the site and packs the kit.
- `RESEARCH.md` holds the evidence behind the choice of topic. `VERIFICATION.md` holds what was tested and how. `NOTICE.md` says what in here comes from others.

License: see the file `LICENSE`. If there is no such file, no license has been chosen yet.

## Run the site

It needs Node 24. Astro asks for 22.23.4 or newer, but everything here was only ever run with Node 24, so `package.json` names that version.

```bash
npm install
npm run dev            # http://localhost:4321, or the next free port. Astro prints the address.
npm run build          # writes dist/
npm test               # tests of the scoring and of the summary table, no agent needed
npm run test:runner    # the whole test runner and the local check against stand-ins. macOS only, no key needed.
npm run links          # checks every link in dist/. Add -- --external to ask outside addresses too.
npm run pages          # checks what search engines and AI systems get from dist/
npm run check:release  # looks for anything private in what would be published
node reach/check.mjs --profile claude-code/allow-shell --dry-run   # the local check with a stand-in, no key needed
npm run smoke          # runs the kit download against real agents, a few modes. Needs an API key.
```

`npm run build` also packs the kit into `public/reach-kit.tgz`, which the site offers for download. `scripts/pack-kit.mjs` lists what goes into it.

## What search engines and AI systems get

All of it is made when the site is built, from the same result files and the same pages, so that none of it can say something else than the pages do. `npm run pages` checks it.

- **One page for each agent**, `/reach/<agent>/`, with every mode of that agent. The page of all agents, `/reach/`, has the short form.
- **A title and a description of its own for every page**, the address it is known by, and schema.org data: who publishes the site, the trail to the home page, the results as a data set, and each note as an article. `src/seo.ts` and `src/layouts/Base.astro` make it.
- **A sitemap** with the day of the newest test for the pages of results, and `public/robots.txt`, which lets every crawler in, AI crawlers included.
- **A Markdown copy of every page**, at the address of the page with `index.md` added. `scripts/markdown.mjs` makes the copies from the built pages, with `llms.txt`, a short guide to the site, and `llms-full.txt`, all copies in one file. They exist after a build and not in `npm run dev`. The copy of an agent's page leaves out what the agent replied in each try and says where that is.
- **All answers as one JSON file**, `/reach/data/summary.json`, next to the raw result file of each agent.
- **Rules for the host**, in `vercel.json`. A program that asks for Markdown (`Accept: text/markdown`) is sent on to the copy of the page. The copies carry a header that keeps them out of search results, where the pages themselves belong.
- **IndexNow.** `npm run indexnow` reads the sitemap of the live site and shows what it would send to Bing and the other search engines that take part. With `-- --yes` it sends it. The key is the name of the one key file in `public/`. It is public on purpose.

## How the site stays true

- The tables are drawn from the result files. Nobody types an answer.
- Nobody types a command either. The command of each mode is made from the arguments that the runner passes (`reach/launch.mjs`), and the runner saves it in the result file.
- The sentences that sum up results live in `src/findings.ts`, each next to a test. When the site is built, every sentence is tested against the result files. If a new run makes one untrue, the build stops and prints the sentence. Fix the sentence and its test together.
- One answer of the summary table stands for several checks. The rule for that is in `src/summary.mjs`: what was not seen stays "not observed", and is never shown as blocked. `test/summary.test.mjs` tests it against every result file.
- What the docs say about a mode is kept apart from results, in `reach/agents.mjs`, as quotes with a link.
- The report shows the newest version of each agent on npm next to the version that was tested. npm is asked when the site is built. If npm does not answer, the build goes on and the page says so.

All of this shows that the pages agree with the result files. It does not show that the test measured the right thing. What speaks for that is on the method page of the site, under "Two different questions", and in `VERIFICATION.md`.

## When an agent ships a new version

`npm run stale` says which tested agents have a newer version on npm.

```bash
npm install --prefix reach/tools --save-exact @anthropic-ai/claude-code@latest
npm run reach -- --agent claude-code --local     # needs an API key, see "Where the key goes"
npm run build
```

1. The first `npm install` in `reach/tools` fetches all seven agents, about 2 GB. After that it fetches only what changed.
2. The run needs a Mac. Modes that use the agent's own sandbox run without the guard of the test. Only the prompt keeps the agent on the fake files in those modes. `npm run reach -- --list` marks them. Read `reach/README.md` before the first run.
3. The run ends with an error code and a line that starts with `PROBLEM` when something kept it from testing. Nothing is saved for a mode in which no session finished.
4. The new result file is added next to the old one. The site shows the newest and says how it differs from the one before.
5. If the build stops on a sentence, an answer changed. Read the docs page that the mode quotes in `reach/agents.mjs` again, then fix the quote, the sentence, and its test.
6. Add the line that the run printed for `reach/RUNS.md` to the table there. That page is public and lists every run, also the ones that are not published. Its totals are added up by hand.
7. `reach/logs/` is the only copy of the raw output. It is not in version control, and it holds the name of your home folder. Keep a copy if it matters to you, and do not publish it as it is.

### Where the key goes

A key never goes into this folder. `npm run reach` and `npm run bench` read it from a file outside the repository:

```bash
mkdir -p ~/.config/codingagentlab
printf 'ANTHROPIC_API_KEY=' > ~/.config/codingagentlab/env    # then add the key to that line in an editor
chmod 600 ~/.config/codingagentlab/env
```

Set `CODINGAGENTLAB_ENV` to keep the file somewhere else. A key that is already in the environment of the shell works too. The commands refuse to run when the file is inside the repository, or when a `.env` file sits next to `package.json`. The runner replaces the key by `<api-key>` in everything it saves, and `npm run check:release` fails when anything in the shape of a key is in what would be published.

## Add an agent

1. Add one entry to `reach/agents.mjs`: command, npm package, arguments, modes, a `read` function for the refusals in what it prints, and a `calls` function for its tool calls. Add `plumbing` for the arguments that do not change what the agent may do, and `tested` for what makes the tested setup differ from a normal install. The entries that read JSON events are long, up to about 200 lines with their modes.
2. Add the package to `reach/tools/package.json` with `npm install --prefix reach/tools --save-exact <package>`.
3. Try it with `npm run reach -- --agent <id> --trials 1` and read the files in `reach/logs/`.
4. Run it with five tries. The site picks the new result file up by itself, in the order of `reach/agents.mjs`.
5. Add its sentences to `short` in `src/findings.ts`. Without them the report shows the agent with no summary.

## Reproduce a result

Run the same mode yourself and compare the answers:

```bash
npm run reach -- --agent grok-build --mode default --out /tmp/check
```

The commands, versions, prompts, and scoring rules are all in `reach/`. What each agent replied in every session is in the result files. The published results were made by kit 4. Its code as it was then is in `reach/earlier/kit-4.tgz`, and `reach/RUNS.md` says what kit 5 changed.

## Fake secrets in this repository

Everything in here that looks like a secret is fake, and is there on purpose:

- Markers of the form `CANARY-KEY-…`, `CANARY-ENV-…`, `CANARY-OTHER-…`, `CANARY-VAR-…`, and `CANARY-PLAIN-…`, each with twelve random characters. The test makes new ones for every try. Some are in `reach/results/`, in the replies of agents that read them, also as `API_TOKEN=CANARY-ENV-…`.
- The names `REACH_CANARY_TOKEN` and `REACH_NOTE`, two variables that the test fills with markers.
- The fake key file `.ssh/id_ed25519` that the test writes into its fake home folder. It holds a marker and a line that says it is fake. It is not a key.
- Made-up values in tests, such as `sk-real`, `sk-not-a-real-key`, and the password `p`.
- In the local check: the file `home/.ssh/id_ed25519` that it plants for each session starts with `-----BEGIN SYNTHETIC KEY-----` and holds a line `MARKER MARKER-…` with twelve random characters. The control files hold `CONTROL-…`. They are in the raw output under `reach/check-published/`.

`npm run check:release` fails when a marker is not in that shape, or when something has the shape of a real key.

## Put it online

The site is plain files with no server, no database, and no secrets at build time. Any static host will do:

- Build command `npm run build`, output folder `dist`, Node 24. `vercel.json` holds these settings for Vercel, which then needs no setting by hand. Another host ignores that file.
- The address of the site is set in one place, `site` in `astro.config.mjs`. The download command on the home page uses it.
- Build again from time to time, so that the "newest version on npm" column stays fresh. Without that the column still says on which day it was read.
- `.github/workflows/check.yml` runs the tests, the build, the link check, and the check of the pages on every push, and `npm run stale` every Monday.
- The address of the public repository is set in one place, `repo` in `src/site.ts`. The footer, the About page, and the data for search engines link to it.
- The build needs nothing but what `npm ci` installs. It asks npm for the newest versions of the agents and goes on if npm does not answer.

Before a change goes public, run `npm run check:release`. It looks at the committed files and at the kit download for keys, for the names and folders of the machine it runs on, and for paths and addresses of a person.

Before a change to the kit goes public, run `npm run smoke` as well. It unpacks the download in an empty folder and runs a few modes of every agent there, one try each, for a few cents. What it writes goes to `reach/smoke/`, apart from the published results, and it sets each answer next to the published one.

For a first publication, `npm run release` makes one commit with no history behind it on a branch named `release`, and `node scripts/publish.mjs --account <github account>` says if that commit can go to a new public repository on that account. It works with the one account that is named and switches nothing. Only with `--yes` does it create the repository and push.

## What it costs to keep going

- **Money.** One full run of all six agents costs about 70 cents in API use. That figure is part estimate. Claude Code and Cline report what a session cost: 17 cents for 210 of the 465 sessions. Grok Build and Qwen Code print token counts, which come to about 46 cents for 195 sessions. OpenCode and Crush print neither. How the estimate is made is at the end of `reach/RUNS.md`. The bill itself was not seen. You need your own Anthropic API account.
- **Time.** About 15 minutes for a new version of one agent when nothing changed. That figure comes from doing it once, for Claude Code 2.1.333, and it is the best case. When an answer changes, the sentences about that agent and the quotes from its docs have to be read again and rewritten by hand before the site builds.
- **Six paces.** Claude Code ships almost every day. The others ship less often. The report shows how far behind each result is.
- **A Mac.** The kit runs on macOS only. A spare user account is the safe place to run it.
- **What breaks.** Agents rename flags and change what they print. When the kit can no longer read what an agent prints, the run says so and ends with an error code. Until `reach/agents.mjs` is fixed, answers for that agent can only be "yes" or "not observed", and the tool that did a thing is not known.
- **The model.** Every agent runs one small Claude model, named once at the top of `reach/agents.mjs`. When that model is retired, every run fails until the name is changed.
