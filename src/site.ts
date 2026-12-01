import { getCollection } from 'astro:content';

export const site = {
  name: 'CodingAgentLab',
  description:
    'Tests of what AI coding agents can read, change, and reach on your machine when they work without asking first.',
  // Used for moments in time, such as when a test ran. Dates of notes have no time zone.
  timeZone: 'America/New_York',
  // The public repository that holds the test kit, the result files, and this site.
  // Leave it empty to show no link to a repository.
  repo: 'https://github.com/yelramy/codingagentlab',
  // Where a reader can send a correction: an email address, or the address of a web page
  // such as the issues of a repository. It is empty until the owner of the site sets it,
  // and while it is empty the pages show no way to get in touch.
  contact: '',
};

// The contact as a link. An address with an @ and no scheme is taken as an email address.
export const contactLink = () => {
  const { contact } = site;
  if (!contact) return null;
  return { href: /^[a-z]+:/i.test(contact) ? contact : contact.includes('@') ? `mailto:${contact}` : `https://${contact}`, text: contact.replace(/^mailto:/i, '') };
};

export const nav = [
  { href: '/reach/', name: 'Full report' },
  { href: '/check/', name: 'Check your setup' },
  { href: '/reach/method/', name: 'Method' },
  { href: '/notes/', name: 'Notes' },
  { href: '/about/', name: 'About' },
];

// A day as search engines and data catalogs want it, such as 2026-11-30, in the time zone of the site.
export const isoDay = (date: string | Date, timeZone = site.timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(date));

type Dated = { data: { date: Date } };
export const newestFirst = (a: Dated, b: Dated) => b.data.date.valueOf() - a.data.date.valueOf();

// Notes are the Markdown files in src/content/notes, newest first.
export async function getPosts() {
  const posts = await getCollection('posts');
  return posts.sort((a, b) => newestFirst(a, b) || a.id.localeCompare(b.id));
}

export const formatDate = (date: Date, timeZone = 'UTC') =>
  date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone });

export const formatCount = (count: number) =>
  new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(count);
