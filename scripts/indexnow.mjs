// Tells the search engines that take part in IndexNow which pages of the live site are new
// or have changed. Bing is one of them, and it passes the list on to the others.
//
//   node scripts/indexnow.mjs           shows what would be sent, and sends nothing
//   node scripts/indexnow.mjs --yes     sends it
//
// It reads the addresses from the sitemap of the live site. The key is the name of the one
// key file in public/. It is not a secret: the protocol asks for it to be public, as proof
// that whoever sends the list also runs the site.

import { globSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const origin = /site: '([^']+)'/.exec(readFileSync(join(root, 'astro.config.mjs'), 'utf8'))[1];
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
const [file] = globSync('*.txt', { cwd: join(root, 'public') }).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
if (!file) stop('There is no key file in public/.');
const key = basename(file, '.txt');
const get = async (address) => {
  const response = await fetch(address, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) stop(`${address} answered ${response.status}. Is the site live?`);
  return response.text();
};

// The live site must hold the key file, or the search engines turn the list down.
if ((await get(`${origin}/${file}`)).trim() !== key) stop(`${origin}/${file} does not hold the key.`);
const index = await get(`${origin}/sitemap-index.xml`);
const maps = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const urlList = (await Promise.all(maps.map(get))).flatMap((map) => [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]));
console.log(`${urlList.length} addresses from the sitemap of ${origin}:`);
for (const address of urlList) console.log(`  ${address}`);

if (!process.argv.includes('--yes')) {
  console.log('\nThis was a dry run. Nothing was sent.');
  process.exit(0);
}
const response = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(origin).host, key, keyLocation: `${origin}/${file}`, urlList }),
  signal: AbortSignal.timeout(30_000),
});
// 200 and 202 both mean that the list was taken.
if (![200, 202].includes(response.status)) stop(`IndexNow answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
console.log(`\nSent. IndexNow answered ${response.status}.`);
