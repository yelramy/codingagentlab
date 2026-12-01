// The report of each published run of the local check, as the check wrote it.
import type { APIContext } from 'astro';
import { published } from '../../../check/published';

export function getStaticPaths() {
  return published.map((entry) => ({ params: { slug: entry.slug }, props: { entry } }));
}

export function GET({ props }: APIContext) {
  return new Response(`${JSON.stringify(props.entry.report, null, 2)}\n`, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
