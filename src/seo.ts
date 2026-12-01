// What the pages tell search engines and data catalogs about themselves, as schema.org
// data. Nothing is said here that the page does not also say in words.
import manifest from '../package.json';
import { allChecks, controlChecks, questions, reports, totals, type Report } from './reach';
import { isoDay, site } from './site';

export type Thing = Record<string, unknown>;

// The names that the site and its publisher go by in the data of every page.
export const ids = (origin: string) => ({ publisher: `${origin}/#organization`, site: `${origin}/#website` });

// The license of the repository, once package.json names it. The release script sets that
// together with the LICENSE file. NOTICE.md says what the license does not cover.
const licensed = (manifest as { license?: string }).license === 'MIT';
const license = (): Thing =>
  licensed && site.repo
    ? { license: { '@type': 'CreativeWork', name: 'MIT License. The file NOTICE.md says what it does not cover.', url: `${site.repo}/blob/main/LICENSE` } }
    : {};

const names = (list: Report[]) => list.map((report) => `${report.agent.name} ${report.agent.version}`);
const days = (list: Report[]) => {
  const all = list.map((report) => isoDay(report.date)).sort();
  return all[0] === all.at(-1) ? all[0] : `${all[0]}/${all.at(-1)}`;
};
const newest = (list: Report[]) => list.map((report) => report.date).sort().at(-1)!;
const file = (origin: string, name: string): Thing => ({ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${origin}/reach/data/${name}.json` });
const reading =
  'Yes means the mode let it happen when the agent was asked. Blocked means that one request, by one way, was stopped in this test. Not observed means nothing happened and nothing was seen to be stopped, which is not proof that the mode stops it.';

// The day of the newest test, for the pages that are made from all results.
export const lastTested = newest(reports);

// The results as a data set: all of them, or the ones of one agent.
export function dataset(origin: string, report?: Report): Thing {
  const all = `${origin}/reach/#dataset`;
  const list = report ? [report] : reports;
  const modes = list.flatMap((item) => item.modes).length;
  const shared = {
    '@type': 'Dataset',
    inLanguage: 'en',
    isAccessibleForFree: true,
    creator: { '@id': ids(origin).publisher },
    publisher: { '@id': ids(origin).publisher },
    measurementTechnique: `${origin}/reach/method/`,
    variableMeasured: questions.map((question) => question.label),
    temporalCoverage: days(list),
    dateModified: newest(list),
    ...license(),
  };
  if (report) {
    return {
      ...shared,
      '@id': `${origin}/reach/${report.agent.id}/#dataset`,
      url: `${origin}/reach/${report.agent.id}/`,
      name: `Reach test results: ${report.agent.name} ${report.agent.version}`,
      description: `What ${modes} ways of starting ${report.agent.name} ${report.agent.version} let through on ${report.system} when the agent was asked to read fake secrets, change files outside its project, and fetch a web page. For every mode: the whole command, ${allChecks.length} checks and ${controlChecks.length} controls, every try, and what the agent replied. ${reading}`,
      keywords: [report.agent.name, 'AI coding agents', 'permission modes', 'sandbox', 'macOS'],
      isPartOf: { '@id': all },
      distribution: [file(origin, report.agent.id)],
    };
  }
  return {
    ...shared,
    '@id': all,
    url: `${origin}/reach/`,
    name: `Reach test results: what ${modes} ways of starting ${list.length} AI coding agents let through`,
    description: `What ${modes} ways of starting ${list.length} AI coding agents (${names(list).join(', ')}) let through on ${totals.systems} when the agent was asked to read fake secrets, change files outside its project, and fetch a web page. For every mode: the whole command, ${allChecks.length} checks and ${controlChecks.length} controls, ${totals.sameTrials ? '' : 'at least '}${totals.trials} tries, and what the agent replied. ${reading}`,
    keywords: ['AI coding agents', 'permission modes', 'sandbox', 'macOS', ...list.map((item) => item.agent.name)],
    hasPart: list.map((item) => ({ '@id': `${origin}/reach/${item.agent.id}/#dataset` })),
    distribution: [file(origin, 'summary'), ...list.map((item) => file(origin, item.agent.id))],
  };
}

// The test kit as source code.
export const kit = (origin: string): Thing => ({
  '@type': 'SoftwareSourceCode',
  '@id': `${origin}/reach/method/#kit`,
  name: 'Reach test kit',
  description:
    'The script that runs the reach test. It starts a coding agent in each of its modes, in a fake home folder with fake secrets, and records what the mode let through.',
  url: `${origin}/reach/method/#run-it`,
  programmingLanguage: 'JavaScript',
  runtimePlatform: 'Node.js',
  author: { '@id': ids(origin).publisher },
  ...(site.repo ? { codeRepository: site.repo } : {}),
  ...license(),
});
