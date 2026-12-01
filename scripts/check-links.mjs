// Checks every link in the built site.
//
//   npm run build && npm run links               links inside the site, with their #anchors
//   npm run links -- --external                  also asks each outside address if it answers
//
// It reads the pages in dist/. A link inside the site must point to a file that exists, and
// a #anchor must point to an id on that page.

import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '..', 'dist');
const origin = 'https://codingagentlab.com';
const pages = globSync('**/*.html', { cwd: dist });
const text = (file) => readFileSync(join(dist, file), 'utf8');
const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));

// The file a site address stands for, or null when there is none.
function fileFor(path) {
  const clean = decodeURIComponent(path);
  const candidates = clean.endsWith('/') ? [join(clean, 'index.html')] : [clean, join(clean, 'index.html')];
  return candidates.find((candidate) => existsSync(join(dist, candidate))) ?? null;
}

const problems = [];
const outside = new Map();
let inside = 0;
for (const page of pages) {
  const html = text(page);
  const from = `/${page.replace(/index\.html$/, '')}`;
  for (const [, raw] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const link = raw.replaceAll('&amp;', '&');
    if (/^(mailto:|data:|chrome:)/.test(link)) continue;
    const url = new URL(link, origin + from);
    if (url.origin !== origin) {
      outside.set(url.href, [...(outside.get(url.href) ?? []), from]);
      continue;
    }
    inside += 1;
    const file = fileFor(url.pathname);
    if (!file) {
      problems.push(`${from}: ${link} points to a page that does not exist`);
    } else if (url.hash && file.endsWith('.html') && !idsOf(text(file)).has(decodeURIComponent(url.hash.slice(1)))) {
      problems.push(`${from}: ${link} points to an anchor that does not exist`);
    }
  }
}
console.log(`${pages.length} pages, ${inside} links inside the site, ${outside.size} different outside addresses.`);

if (process.argv.includes('--external')) {
  // A host that is busy or that limits requests answers 429 or 503. Those get a few more tries.
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // GitHub limits how often its pages can be asked for, and answers 429 or 503 when that
  // is used up. The page of a file in a repository stands for a file, and the same file can
  // be asked for at GitHub's address for raw files, which is not limited in that way.
  const limited = [];
  const rawFile = (address) => /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^?#]+)/.exec(address);
  const ask = async (address) => {
    const first = await page(address);
    const file = first && /answered (429|503)/.test(first) ? rawFile(address) : null;
    if (!file) return first;
    const second = await page(`https://raw.githubusercontent.com/${file[1]}/${file[2]}/${file[3]}`);
    if (second) return first;
    limited.push(address);
    return null;
  };
  const page = async (address) => {
    let problem = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (attempt) await pause(3000 * attempt);
      try {
        const response = await fetch(address, {
          redirect: 'follow',
          signal: AbortSignal.timeout(20_000),
          // Some hosts turn away anything that does not look like a browser.
          headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' },
        });
        if (response.ok) return null;
        problem = `answered ${response.status}`;
        if (![429, 503].includes(response.status)) return problem;
      } catch (error) {
        problem = `did not answer (${error.cause?.code ?? error.name})`;
      }
    }
    return problem;
  };
  const results = await Promise.all([...outside].map(async ([address, from]) => ({ address, from, problem: await ask(address) })));
  for (const { address, from, problem } of results) {
    if (problem) problems.push(`${from[0]}: ${address} ${problem}`);
  }
  console.log(`Asked ${results.length} outside addresses.`);
  if (limited.length) console.log(`GitHub limited the requests for ${limited.length} of its pages. The files they show were found at its address for raw files.`);
}

for (const problem of problems) console.log(`  ${problem}`);
console.log(problems.length ? `${problems.length} problems.` : 'No problems.');
process.exit(problems.length ? 1 : 0);
