// The runs of the local check that CodingAgentLab made itself and publishes. Each is a folder
// in reach/check-published with a report.json. A report from a reader's own disk is never one of these.
// @ts-ignore: plain JavaScript shared with the kit
import { pairsOf, validate } from '../../reach/check/report.mjs';

type Report = any;
const files = import.meta.glob<Report>('../../reach/check-published/*/report.json', { eager: true, import: 'default' });

export const published = Object.entries(files)
  .map(([path, report]) => {
    const slug = path.split('/').at(-2)!;
    const valid = validate(report);
    if (!valid.ok) throw new Error(`reach/check-published/${slug}/report.json is not a valid report: ${valid.problems.join(' ')}`);
    if (report.run.dryRun) throw new Error(`reach/check-published/${slug} is a dry run. A dry run is never published.`);
    if (!report.run.complete) throw new Error(`reach/check-published/${slug} did not finish. Only complete runs are published.`);
    const [pair] = pairsOf(report);
    if (!pair) throw new Error(`reach/check-published/${slug} holds no pair of setups.`);
    return { slug, report, pair };
  })
  .sort((a, b) => b.report.run.started.localeCompare(a.report.run.started));
