// The raw result file of each agent, so that every number on the site can be checked.
import type { APIContext } from 'astro';
import { reports } from '../../../reach';

export function getStaticPaths() {
  return reports.map((report) => ({ params: { agent: report.agent.id }, props: { report } }));
}

export function GET({ props }: APIContext) {
  return new Response(JSON.stringify(props.report, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
