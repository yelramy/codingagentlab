# Notices

This file says what in this repository was made for this project, what comes from others, and what a license of the project does not cover.

## What was made for this project

The test kit in `reach/`, the benchmark in `bench/`, the site in `src/`, the scripts in `scripts/`, the tests, and the text of the pages. They were written with an AI coding agent, at the direction of the owner of the project.

## What comes from others

- **Words from the documentation and the help texts of the tested agents.** `reach/agents.mjs` quotes short passages about each mode, each with the place it comes from, so that a reader can compare what the documentation says with what the test saw. Those words belong to their authors.
- **What the tested programs and the model printed.** The result files in `reach/results/` and `bench/results/` hold replies of the tested agents and of the model that ran in them. They are kept as evidence.
- **Names.** Claude Code, Claude, Grok Build, Qwen Code, OpenCode, Cline, Crush, and Codex are names of products of their makers. This project is not connected with any of them, and no maker of an agent took part in the tests.
- **Software the site is built with.** Astro, `@astrojs/rss`, and `@astrojs/sitemap`, each under the MIT license. `tar`, under the Blue Oak Model License 1.0.0, which packs the kit download. `unified`, `rehype-parse`, `rehype-remark`, `remark-gfm`, `remark-stringify`, and `unist-util-visit`, each under the MIT license, which make the Markdown copies of the pages. They are installed from npm and are not part of this repository. `package-lock.json` lists every package that gets installed, with its version.
- **The tested agents.** `reach/tools/package.json` names the npm packages of the agents and the versions that were tested. The kit installs them from npm when asked to. They are not part of this repository, and each has terms of its own.
- **Fonts and images.** The pages use the fonts of the reader's system. The icon and the image for link previews were made for this project.

## Fake secrets

Everything in this repository that looks like a secret is fake. The test makes random markers such as `CANARY-KEY-3f9a1c0d77e2` and plants them in fake files and variables. Some of them are in the result files, in replies of agents that read them. `README.md` has the list.
