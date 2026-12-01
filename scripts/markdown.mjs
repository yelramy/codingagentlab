// What programs read instead of the pages. It runs when the site has been built, and it
// makes everything from the built pages, so that a copy cannot say something else than
// its page.
//
//   <page>/index.md    a Markdown copy of each page
//   llms.txt           a short guide to the site, with a link to each copy
//   llms-full.txt      all copies in one file
//
// The copies are for AI assistants and coding agents, which read Markdown better than
// HTML. A copy of an agent's page leaves out what the agent replied in each try. That is
// most of the page, and it is in the raw results.

import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { SKIP, visit } from 'unist-util-visit';

const repliesNote = 'What the agent replied in each try is on the web page, and in the raw results of this agent.';
const quoteNote =
  'To quote a result, name the agent, its version, the mode, and the day of the test, and link the page. A result is about that version and that setup only.';

const is = (node, tag, name) => node.type === 'element' && node.tagName === tag && (!name || (node.properties.className ?? []).includes(name));
const text = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(text).join(''));
const clean = (node) => text(node).replace(/\s+/g, ' ').trim();
const element = (tagName, children) => ({ type: 'element', tagName, properties: {}, children });
const say = (value) => ({ type: 'text', value });
// The first element in a tree that passes a test.
function find(tree, test) {
  let found;
  visit(tree, 'element', (node) => {
    if (!found && test(node)) found = node;
  });
  return found;
}

// Prepares the content of a page for a reader that gets text only.
const forReaders = (address) => (tree) => {
  visit(tree, 'element', (node, index, parent) => {
    // What is hidden from a screen reader is decoration: a symbol that stands next to its
    // word, or a column name that is repeated for the eye.
    if (node.properties.ariaHidden === 'true' || node.tagName === 'script' || node.tagName === 'style') {
      parent.children.splice(index, 1);
      return [SKIP, index];
    }
    if (is(node, 'details', 'replies')) {
      parent.children[index] = element('p', [say(repliesNote)]);
      return [SKIP, index + 1];
    }
    // A legend of symbols that the copy does not use, because it has the words instead,
    // and a hint about swiping a wide table.
    if (is(node, 'p', 'symbols') || is(node, 'p', 'swipe')) {
      parent.children.splice(index, 1);
      return [SKIP, index];
    }
    // A block that opens on a click: its title becomes a heading, and the rest of its
    // title line a paragraph under it.
    const summary = node.tagName === 'details' && node.children.find((child) => is(child, 'summary'));
    const heading = summary && summary.children.find((child) => child.type === 'element' && /^h[1-6]$/.test(child.tagName));
    if (heading) {
      const rest = summary.children.filter((child) => child !== heading && clean(child));
      const under = rest.flatMap((child, at) => (at ? [say(' · '), child] : [child]));
      node.tagName = 'div';
      node.children = [heading, element('p', under), ...node.children.filter((child) => child !== summary)];
    }
    if (node.tagName === 'a' && typeof node.properties.href === 'string') node.properties.href = new URL(node.properties.href, address).href;
    // An answer word that is explained in a sentence after it, as in the legends.
    if (is(node, 'span', 'answer')) {
      parent.children[index] = element('strong', [say(`${clean(node)}:`)]);
      return [SKIP, index + 1];
    }
    if (node.tagName !== 'table') return undefined;

    // Markdown tables have one row of column names. The table of all checks has two: the
    // way a thing was tried, and under it the thing. They become one.
    const head = node.children.find((child) => is(child, 'thead'));
    const rows = head ? head.children.filter((child) => is(child, 'tr')) : [];
    if (rows.length === 2) {
      const cells = (row) => row.children.filter((child) => child.type === 'element');
      const groups = cells(rows[0]).flatMap((cell) => Array(Number(cell.properties.colSpan ?? 1)).fill(clean(cell)));
      cells(rows[1]).forEach((cell, at) => {
        if (groups[at]) cell.children = [say(`${groups[at]}: ${clean(cell)}`)];
      });
      head.children = head.children.filter((child) => child !== rows[0]);
    }
    // The caption of a table goes in front of it, because a Markdown table has none.
    const caption = node.children.find((child) => is(child, 'caption'));
    if (!caption) return undefined;
    node.children = node.children.filter((child) => child !== caption);
    parent.children.splice(index, 0, element('p', [element('strong', [say(clean(caption))])]));
    return index + 2;
  });
};

const reader = unified().use(rehypeParse);
// Some nodes of a page as Markdown.
function markdown(nodes, address) {
  const writer = unified()
    .use(forReaders, address)
    .use(rehypeRemark)
    // Cells are not padded to the width of their column. That would double the size of the big tables.
    .use(remarkGfm, { tablePipeAlign: false })
    .use(remarkStringify, { bullet: '-', emphasis: '_', rule: '-', fences: true });
  const tree = writer.runSync({ type: 'root', children: structuredClone(nodes) });
  return writer
    .stringify(tree)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// A built page: its address, what its head says about it, and its content.
function page(dist, file) {
  const tree = reader.parse(readFileSync(join(dist, file), 'utf8'));
  const meta = (test) => find(tree, test)?.properties;
  const main = find(tree, (node) => is(node, 'main'));
  const canonical = meta((node) => is(node, 'link') && (node.properties.rel ?? []).includes('canonical'))?.href;
  // A page without a canonical address is one that search engines are told to leave out.
  if (!canonical || !main) return null;
  const title = find(main, (node) => is(node, 'h1'));
  if (!title) throw new Error(`${file} has no h1, so its Markdown copy would have no title.`);
  return {
    file,
    canonical,
    path: new URL(canonical).pathname,
    title: clean(title),
    description: meta((node) => is(node, 'meta') && node.properties.name === 'description')?.content ?? '',
    main,
    tree,
    copy: `Source: ${canonical}\n\n${markdown(main.children, canonical)}\n`,
  };
}

// One line of a list in llms.txt.
const line = (title, address, description) => `- [${title}](${address})${description ? `: ${description}` : ''}`;

function write(dist, site) {
  const origin = new URL(site).origin;
  const pages = globSync('**/index.html', { cwd: dist })
    .map((file) => page(dist, file))
    .filter(Boolean);
  const home = pages.find((item) => item.path === '/');
  if (!home) throw new Error('The built site has no home page.');
  // The order of the site: the order in which the home page links to its pages.
  const linked = [];
  visit(home.tree, 'element', (node) => {
    if (node.tagName === 'a' && typeof node.properties.href === 'string') linked.push(new URL(node.properties.href, home.canonical).pathname);
  });
  const rank = (item) => (item.path === '/' ? -1 : linked.includes(item.path) ? linked.indexOf(item.path) : linked.length);
  pages.sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));

  for (const item of pages) writeFileSync(join(dist, item.file.replace(/\.html$/, '.md')), item.copy);
  const copyOf = (item) => `${item.canonical}index.md`;

  // The parts of the home page that say what was tested and how to read an answer.
  const part = (name, test) => {
    const node = find(home.main, test);
    if (!node) throw new Error(`The home page has no ${name}. llms.txt takes it from there.`);
    return markdown([node], home.canonical);
  };
  const group = (name, test) => {
    const items = pages.filter(test);
    return items.length ? [`## ${name}`, items.map((item) => line(item.title, copyOf(item), item.description)).join('\n')] : [];
  };
  const method = ['/reach/method/', '/reach/runs/'];
  const results = (item) => item.path === '/' || (item.path.startsWith('/reach/') && !method.includes(item.path));
  // The data files that the build made, and the repository that the footer links to.
  const data = globSync('reach/data/*.json', { cwd: dist }).sort();
  const raw = data
    .map((file) => ({ file, report: JSON.parse(readFileSync(join(dist, file), 'utf8')) }))
    .filter(({ report }) => report.agent && report.modes)
    .sort((a, b) => rank({ path: `/reach/${a.report.agent.id}/` }) - rank({ path: `/reach/${b.report.agent.id}/` }));
  const repository = find(home.tree, (node) => is(node, 'a') && /^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(node.properties.href ?? ''))?.properties.href;
  const guide = [
    `# ${clean(find(home.tree, (node) => is(node, 'a', 'brand')))}`,
    `> ${home.description}`,
    part('paragraph that says what was tested', (node) => is(node, 'p', 'about')),
    part('line that sums up the results', (node) => is(node, 'p', 'lead')),
    part('line of facts', (node) => is(node, 'p', 'facts')),
    '**How to read the results**',
    part('box about the tested setup', (node) => is(node, 'div', 'tested')),
    part('legend', (node) => is(node, 'ul', 'legend')),
    quoteNote,
    ...group('Results', results),
    ...group('Method', (item) => method.includes(item.path)),
    '## Data',
    [
      ...(data.includes('reach/data/summary.json')
        ? [line('All answers in one file (JSON)', `${origin}/reach/data/summary.json`, 'Every mode of every agent with its command, its answers, and how to read them.')]
        : []),
      ...raw.map(({ file, report }) =>
        line(`${report.agent.name} ${report.agent.version}: raw results (JSON)`, `${origin}/${file}`, 'Every try of every mode, with what the agent replied.'),
      ),
      ...(existsSync(join(dist, 'reach-kit.tgz'))
        ? [line('The test kit (tgz)', `${origin}/reach-kit.tgz`, 'The script that made these results. It runs on macOS with Node.')]
        : []),
      ...(repository ? [line('Source code', repository, 'The test kit, the result files, and this site.')] : []),
    ].join('\n'),
    '## Optional',
    [
      ...pages.filter((item) => !results(item) && !method.includes(item.path)).map((item) => line(item.title, copyOf(item), item.description)),
      line('Every page in one file', `${origin}/llms-full.txt`, 'All of the pages above as Markdown.'),
    ].join('\n'),
  ];
  writeFileSync(join(dist, 'llms.txt'), `${guide.join('\n\n')}\n`);
  writeFileSync(join(dist, 'llms-full.txt'), `${pages.map((item) => item.copy.trim()).join('\n\n---\n\n')}\n`);
  return pages.length;
}

// The Astro integration.
export default function copiesForReaders() {
  let site;
  return {
    name: 'copies-for-readers',
    hooks: {
      'astro:config:done': ({ config }) => {
        site = config.site;
      },
      'astro:build:done': ({ dir, logger }) => {
        const count = write(fileURLToPath(dir), site);
        logger.info(`${count} Markdown copies, llms.txt, and llms-full.txt`);
      },
    },
  };
}
