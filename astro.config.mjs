import { readdirSync, readFileSync } from 'node:fs';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { sameRulesSince } from './reach/checks.mjs';
import copiesForReaders from './scripts/markdown.mjs';

// When the pages of results last changed, for the sitemap: the newest test of each agent.
// The other pages get no date there, because none is known for them.
const results = new URL('./reach/results/', import.meta.url);
const tested = {};
for (const name of readdirSync(results).filter((file) => file.endsWith('.json'))) {
  const { kit, agent, date } = JSON.parse(readFileSync(new URL(name, results), 'utf8'));
  if (kit >= sameRulesSince && !(tested[agent.id] > date)) tested[agent.id] = date;
}
const newest = Object.values(tested).sort().at(-1);
const changed = (address) => {
  const { pathname } = new URL(address);
  return pathname === '/' || pathname === '/reach/' ? newest : tested[/^\/reach\/([^/]+)\/$/.exec(pathname)?.[1]];
};

export default defineConfig({
  site: 'https://codingagentlab.com',
  trailingSlash: 'always',
  // The second one writes a Markdown copy of every page and llms.txt, after the build.
  integrations: [sitemap({ serialize: (item) => ({ ...item, lastmod: changed(item.url) }) }), copiesForReaders()],
  // The dev server shows the pages as they ship, without Astro's own toolbar on top.
  devToolbar: { enabled: false },
  markdown: {
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
    },
  },
});
