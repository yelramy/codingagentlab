// Asks npm for the newest version of a package when the site is built, to show when a
// tested version is no longer the newest. Nothing is saved between builds.

// Another address can be set for a mirror, or to try out what the site does when npm
// cannot be reached.
const registry = process.env.NPM_REGISTRY ?? 'https://registry.npmjs.org';

export type Newest = { version: string; published: string | null } | { problem: 'not found' | 'not reached' };

async function get(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  return response.ok ? response.json() : response.status;
}

export async function newest(pkg: string): Promise<Newest> {
  try {
    const latest = await get(`${registry}/${pkg.replace('/', '%2F')}/latest`);
    if (latest === 404) return { problem: 'not found' };
    if (typeof latest === 'number') return { problem: 'not reached' };
    // The day it was published comes from the search, which is allowed to fail.
    const search = await get(`${registry}/-/v1/search?size=20&text=${encodeURIComponent(pkg)}`).catch(() => null);
    const found = search?.objects?.find((result: any) => result.package.name === pkg && result.package.version === latest.version);
    return { version: latest.version, published: found?.package.date ?? null };
  } catch {
    return { problem: 'not reached' };
  }
}
