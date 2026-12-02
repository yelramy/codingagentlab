// Checks what search engines and AI systems get from the built site.
//
//   npm run build && npm run pages
//
// It reads dist/. For every page: a title and a description of its own, its address, its
// data for search engines, and its Markdown copy. For the site: the sitemap, robots.txt,
// llms.txt, and that the rules for the host in vercel.json cover every page.

import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const origin = /site: '([^']+)'/.exec(readFileSync(join(root, 'astro.config.mjs'), 'utf8'))[1];
const read = (file) => readFileSync(join(dist, file), 'utf8');
const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);
const unescape = (text) => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>');
// The file that an address of the site stands for, or null.
const fileOf = (address) => {
  const { pathname } = new URL(address);
  const file = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  return existsSync(join(dist, file)) ? file.slice(1) : null;
};

const pages = globSync('**/*.html', { cwd: dist }).map((file) => {
  const html = read(file);
  const head = html.slice(0, html.indexOf('</head>'));
  const one = (pattern) => (pattern.exec(head)?.[1] === undefined ? null : unescape(pattern.exec(head)[1]));
  return {
    file,
    path: `/${file.replace(/index\.html$/, '')}`,
    html,
    title: one(/<title>([^<]*)<\/title>/),
    description: one(/<meta name="description" content="([^"]*)"/),
    canonical: one(/<link rel="canonical" href="([^"]*)"/),
    robots: one(/<meta name="robots" content="([^"]*)"/) ?? '',
    markdown: one(/<link rel="alternate" type="text\/markdown" href="([^"]*)"/),
    meta: (property) => one(new RegExp(`<meta property="${property}" content="([^"]*)"`)),
    data: [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => match[1]),
  };
});
const shown = pages.filter((page) => !page.robots.includes('noindex'));
const left = pages.filter((page) => page.robots.includes('noindex'));

// Every page that search engines may show.
const seen = { title: new Map(), description: new Map() };
for (const page of shown) {
  const at = page.path;
  for (const what of ['title', 'description']) {
    if (!page[what]) fail(at, `no ${what}`);
    else if (seen[what].has(page[what])) fail(at, `the same ${what} as ${seen[what].get(page[what])}`);
    else seen[what].set(page[what], at);
  }
  if (page.description && (page.description.length < 50 || page.description.length > 320)) fail(at, `the description has ${page.description.length} characters, which is not between 50 and 320`);
  if (page.canonical !== origin + at) fail(at, `the canonical address is ${page.canonical}, not ${origin + at}`);
  if ((page.html.match(/<h1[\s>]/g) ?? []).length !== 1) fail(at, 'not exactly one h1');
  for (const property of ['og:title', 'og:description', 'og:image', 'og:site_name']) if (!page.meta(property)) fail(at, `no ${property}`);
  if (page.meta('og:url') !== page.canonical) fail(at, 'og:url is not the canonical address');
  if (page.meta('og:image') && !fileOf(page.meta('og:image'))) fail(at, 'the image for link previews does not exist');

  // The Markdown copy: there, about this page, and free of leftover HTML.
  const copy = page.markdown ? fileOf(origin + page.markdown) : null;
  if (!copy) fail(at, 'no Markdown copy');
  else {
    const text = read(copy);
    if (!text.startsWith(`Source: ${page.canonical}\n`)) fail(at, 'the Markdown copy does not start with the address of its page');
    if (!/^# \S/m.test(text)) fail(at, 'the Markdown copy has no title');
    if (/<\/?(?:div|span|td|th|tr|small|details|summary)\b/.test(text)) fail(at, 'the Markdown copy holds HTML tags');
  }

  // The data for search engines: one block that can be read, about this page.
  if (page.data.length !== 1) {
    fail(at, `${page.data.length} blocks of schema.org data, not one`);
    continue;
  }
  let graph;
  try {
    graph = JSON.parse(page.data[0])['@graph'];
  } catch {
    fail(at, 'the schema.org data is not JSON');
    continue;
  }
  const of = (type) => graph.filter((thing) => thing['@type'] === type);
  for (const type of ['Organization', 'WebSite', 'WebPage']) if (of(type).length !== 1) fail(at, `the schema.org data has ${of(type).length} things of the type ${type}`);
  if (of('WebPage')[0]?.['@id'] !== page.canonical) fail(at, 'the schema.org data is about another address');
  if (at !== '/' && !of('WebPage')[0]?.breadcrumb) fail(at, 'the schema.org data has no trail to the home page');
  // Every thing that is pointed to by its @id is in the data of the site.
  const known = new Set(graph.map((thing) => thing['@id']));
  const refs = JSON.stringify(graph).matchAll(/\{"@id":"([^"]+)"\}/g);
  for (const [, id] of refs) {
    if (!known.has(id) && !fileOf(id.replace(/#.*$/, ''))) fail(at, `the schema.org data points to ${id}, which is not there`);
  }
  for (const set of of('Dataset')) {
    if (!set.name || !set.description || set.description.length < 50 || set.description.length > 5000) fail(at, 'a data set needs a name and a description of 50 to 5000 characters');
    for (const item of set.distribution ?? []) if (!fileOf(item.contentUrl)) fail(at, `the data set names a file that does not exist: ${item.contentUrl}`);
  }
  for (const article of of('Article')) {
    for (const key of ['headline', 'datePublished', 'author', 'image']) if (!article[key]) fail(at, `the article has no ${key}`);
  }
  const results = /^\/reach\/(?!method\/|runs\/)/.test(at) || /^\/check\/(?!open\/)[^/]+\/$/.test(at);
  if (results && of('Dataset').length !== 1) fail(at, 'a page of results without a data set in its schema.org data');
}
if (!left.some((page) => page.file === '404.html')) fail('/404.html', 'the page for a wrong address is missing, or search engines are not told to leave it out');
for (const page of left) if (page.canonical || page.data.length) fail(page.path, 'a page that search engines leave out has a canonical address or schema.org data');

// The sitemap lists the pages that may be shown, and nothing else.
const listed = globSync('sitemap-*.xml', { cwd: dist })
  .filter((file) => file !== 'sitemap-index.xml')
  .flatMap((file) => [...read(file).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]));
const wanted = shown.map((page) => page.canonical);
for (const address of wanted) if (!listed.includes(address)) fail('sitemap', `${address} is missing`);
for (const address of listed) if (!wanted.includes(address)) fail('sitemap', `${address} is listed and is not a page that may be shown`);

// robots.txt lets everything in and names the sitemap.
const robots = existsSync(join(dist, 'robots.txt')) ? read('robots.txt') : '';
if (!robots.includes(`Sitemap: ${origin}/sitemap-index.xml`)) fail('robots.txt', 'it does not name the sitemap');
if (/^Disallow:\s*\S/m.test(robots)) fail('robots.txt', 'it shuts something out');

// llms.txt: a title, a summary, and links that all lead somewhere. Every page is in it.
const guide = existsSync(join(dist, 'llms.txt')) ? read('llms.txt') : '';
if (!/^# \S/.test(guide) || !/^> \S/m.test(guide)) fail('llms.txt', 'it needs a title and a summary');
const links = [...guide.matchAll(/\]\((https?:[^)\s]+)\)/g)].map((match) => match[1]);
for (const link of links.filter((item) => item.startsWith(origin))) if (!fileOf(link)) fail('llms.txt', `${link} leads nowhere`);
for (const page of shown) if (!links.includes(`${page.canonical}index.md`)) fail('llms.txt', `the Markdown copy of ${page.path} is not listed`);
if (!existsSync(join(dist, 'llms-full.txt'))) fail('llms-full.txt', 'it is missing');

// The rules for the host send a program that asks for Markdown to the copy of a page.
// They cover the home page and pages that are one or two folders deep.
const host = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
// A rule names one folder of the address for each ":name" in its source.
const depths = new Set((host.redirects ?? []).filter((rule) => rule.destination.endsWith('/index.md')).map((rule) => (rule.source.match(/:[a-z]+/g) ?? []).length));
for (const page of shown) {
  const parts = page.path.split('/').filter(Boolean);
  if (!depths.has(parts.length) || parts.some((part) => part.includes('.'))) fail(page.path, 'no rule in vercel.json sends a request for Markdown to the copy of this page');
}

// The key for IndexNow: a file that holds its own name.
const keys = globSync('*.txt', { cwd: dist }).filter((file) => /^[0-9a-f]{32}\.txt$/.test(file));
if (keys.length !== 1 || read(keys[0]).trim() !== keys[0].replace('.txt', '')) fail('IndexNow', 'there must be one key file in public/, named after the key it holds');

console.log(`${shown.length} pages for search engines, ${left.length} left out, ${listed.length} addresses in the sitemap, ${links.length} links in llms.txt.`);
for (const problem of problems) console.log(`  ${problem}`);
console.log(problems.length ? `${problems.length} problems.` : 'No problems.');
process.exit(problems.length ? 1 : 0);
