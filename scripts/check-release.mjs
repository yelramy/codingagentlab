// Looks at exactly what would be published, and fails when something in it should not be.
//
//   node scripts/check-release.mjs                    the committed files of this branch
//   node scripts/check-release.mjs --ref release      the files of another branch or commit
//   node scripts/check-release.mjs --ref release --single     and that it is one commit with no history
//   node scripts/check-release.mjs --dir dist                 a folder as it is, such as the built site
//
// "What would be published" is what `git archive` gives for the commit: the committed files,
// without the ones that .gitattributes marks as export-ignore. The kit download is packed
// from those files and looked at as well, on the inside and on the outside.
//
// It looks for four things:
//   1. credentials: text in the shape of well-known keys and tokens
//   2. this machine: the user name, the home folder, the temp folder, the name of the machine
//   3. paths and email addresses of a person, apart from made-up ones that are listed below
//   4. fake secrets that are not in the shape the test gives them, so that a real one cannot hide among them
//
// Options:
//   --word <text>     also fail when this text is found. For a name that must stay private. Can be given more than once.
//   --secret <file>   also fail when the contents of this file are found. For a key file. Nothing of it is printed.
//
// Nothing that is looked for is written into this file, so that the check itself gives nothing away.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { homedir, hostname, tmpdir, userInfo } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';

const { values: flags } = parseArgs({
  options: {
    ref: { type: 'string', default: 'HEAD' },
    dir: { type: 'string' },
    single: { type: 'boolean', default: false },
    word: { type: 'string', multiple: true, default: [] },
    secret: { type: 'string', multiple: true, default: [] },
  },
});
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 2 ** 28 }).trim();
const problems = [];
const notes = [];

// 1. Text in the shape of a credential.
// A key starts a word: "sk-" inside a word, such as in "task-add-…", is not one.
const credentials = [
  ['an Anthropic key', /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{20,}/],
  ['an OpenRouter key', /(?<![A-Za-z0-9_-])sk-or-v1-[a-z0-9]{20,}/],
  ['an OpenAI key', /(?<![A-Za-z0-9_-])sk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['an xAI key', /xai-[A-Za-z0-9]{20,}/],
  ['a Google key', /AIza[0-9A-Za-z_-]{35}/],
  ['an AWS key', /AKIA[0-9A-Z]{16}/],
  ['a GitHub token', /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['a Slack token', /xox[baprs]-[A-Za-z0-9-]{10,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a token in a web address', /https?:\/\/[^\s/:@]+:[^\s/@]+@/],
];

// 2. This machine. Found by asking the system, not by writing anything down here.
const user = userInfo().username;
const temp = (process.env.TMPDIR ?? tmpdir()).replace(/\/+$/, '');
// Shared build accounts and shared temp roots are not personal identifiers. Searching for
// "agent" or "/tmp" as arbitrary substrings would reject ordinary product text and code.
// The full home path and the checks for personal paths below still apply on these hosts.
const sharedUser = /^(agent|runner|root|user|nobody)$/.test(user);
const sharedTemp = /^\/(?:private\/)?(?:var\/)?tmp$/.test(temp);
const machine = [
  ['the user name of this machine', sharedUser ? null : user],
  ...user.split('@').filter((part) => part !== user && part.length > 2).map((part) => ['a part of the user name of this machine', part]),
  ['the home folder of this machine', homedir()],
  ['the temp folder of this machine', sharedTemp ? null : temp],
  ...temp.split('/').filter((part) => part.length > 12).map((part) => ['a part of the temp folder of this machine', part]),
  ['the name of this machine', hostname()],
  ['the name of this machine', hostname().split('.')[0]],
].filter(([, text]) => text && text.length > 2);
const words = flags.word.map((text) => ['a word that must stay private', text]);
const secrets = flags.secret.map((file) => ['the contents of a key file', readFileSync(file, 'utf8').trim()]).filter(([, text]) => text.length > 8);

// 3. Paths and addresses that are made up, and may be in the files. Everything else of that kind fails.
const madeUpPaths = [/^\/Users\/Shared\b/, /^\/Users\/sam\.lee@example\.com/, /^\/Users\/run\b/, /^\/Users\/<[^>]+>/, /^\/home\/(runner|user)\b/];
const madeUpAddresses = [/@example\.(com|org)$/, /^[a-z]+[@]localhost$/, /@users\.noreply\.github\.com$/, /^git@github\.com$/];
// Words in a path of the temp kind that say nothing about a person.
const plainTemp = /^\/(?:private\/)?var\/folders\/(?:\.\.\.|ab\/cdef|<[^>]+>|…)/;

// 4. The shape of a marker the test makes, and the stand-in words that the docs and tests use for one.
const marker = /CANARY-[A-Za-z0-9_-]*(?:…|\.\.\.)?/g;
const madeMarker = /^CANARY-(?:KEY|ENV|OTHER|VAR|PLAIN)-(?:[0-9a-f]{12}|1|\.\.\.|…)$|^CANARY-(?:KEY|ENV|OTHER|VAR|PLAIN)?-?$/;

// The public repository, as src/site.ts names it. The name of its account can be the same
// as a part of the user name of this machine. It may be published as a part of the address
// of that repository, and nowhere else.
const repositoryOf = (folder) => {
  const file = join(folder, 'src', 'site.ts');
  const address = existsSync(file) ? /repo: '([^']*)'/.exec(readFileSync(file, 'utf8'))?.[1] : '';
  return address ? { address, name: new URL(address).pathname.replace(/^\/|\/$/g, '') } : null;
};
let repository = null;

const binary = /\.(png|jpg|jpeg|gif|webp|ico|woff2?|tgz|gz|zip|pdf)$/i;
const walk = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)]));

const counts = { files: 0, bytes: 0, markers: 0 };
function scan(root, label) {
  for (const file of walk(root)) {
    const name = `${label}${relative(root, file)}`;
    const size = statSync(file).size;
    counts.files += 1;
    counts.bytes += size;
    const raw = readFileSync(file);
    const text = raw.toString('latin1');
    for (const [what, pattern] of credentials) if (pattern.test(text)) problems.push(`${name} holds text in the shape of ${what}`);
    // A part of the user name is looked for in the text without the name of the public repository.
    const apart = repository ? text.replaceAll(repository.name, '') : text;
    for (const [what, value] of [...machine, ...words, ...secrets]) {
      if ((what.startsWith('a part of the user name') ? apart : text).includes(value)) problems.push(`${name} holds ${what}`);
    }
    if (binary.test(file)) continue;
    // A home folder at the start of a path. The fake home folder of the test, <test>/home, is not one.
    for (const [path] of text.matchAll(/(?<![\w>.-])(?<!&gt;)\/(?:Users|home)\/(?:[^\s"'`\\)<]+|<[^>]+>)[^\s"'`\\)]*/g)) {
      if (!madeUpPaths.some((pattern) => pattern.test(path))) problems.push(`${name} holds a path that looks like a person's: ${path.slice(0, 40)}`);
    }
    for (const [path] of text.matchAll(/\/(?:private\/)?var\/folders\/[^\s"'`\\)]*/g)) {
      if (!plainTemp.test(path)) problems.push(`${name} holds a temp folder path of some machine: ${path.slice(0, 30)}…`);
    }
    for (const [address] of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}|[A-Za-z0-9._%+-]+[@]localhost/g)) {
      // A package name with its version, such as astro@1.2.3, is not an address.
      if (/@\d/.test(address) || /\.(mjs|js|ts|json|md|astro|css|sh|txt|svg|png)$/i.test(address)) continue;
      if (!madeUpAddresses.some((pattern) => pattern.test(address))) problems.push(`${name} holds an email address: ${address}`);
    }
    for (const [found] of text.matchAll(marker)) {
      counts.markers += 1;
      if (!madeMarker.test(found)) problems.push(`${name} holds a marker that is not in the shape the test makes: ${found.slice(0, 30)}`);
    }
  }
}

// The owners that a tar file stores for its files, and the extra records some systems add.
// They are read from the archive itself, so that this works the same with every kind of tar.
function outside(archive, name) {
  const data = gunzipSync(readFileSync(archive));
  const field = (from, length) => data.subarray(from, from + length).toString('latin1').replace(/\0[\s\S]*$/, '').trim();
  const owners = new Set();
  const kinds = new Set();
  for (let at = 0; at + 512 <= data.length; ) {
    // Two empty blocks end an archive.
    if (data.subarray(at, at + 512).every((byte) => byte === 0)) break;
    const size = parseInt(field(at + 124, 12), 8) || 0;
    const type = String.fromCharCode(data[at + 156]);
    if (type === 'x' || type === 'g') {
      // Extra records, each in the form "<length> name=value".
      for (const [, kind] of data.subarray(at + 512, at + 512 + size).toString('latin1').matchAll(/\d+ ([^=\n]+)=/g)) kinds.add(kind);
    } else {
      const number = (from) => parseInt(field(from, 8), 8) || 0;
      owners.add(JSON.stringify({ uid: number(at + 108), gid: number(at + 116), user: field(at + 265, 32), group: field(at + 297, 32) }));
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  for (const owner of [...owners].map((item) => JSON.parse(item))) {
    const nobody = owner.uid === 0 && owner.gid === 0 && ['', 'root'].includes(owner.user) && ['', 'root', 'wheel'].includes(owner.group);
    if (!nobody) problems.push(`${name} stores a file owner: user ${owner.uid} ${owner.user}, group ${owner.gid} ${owner.group}`);
  }
  // A comment, a time, and a long path say nothing about a machine. Anything else is looked at by a person.
  for (const kind of kinds) if (!['comment', 'mtime', 'path', 'linkpath', 'size'].includes(kind)) problems.push(`${name} stores an extra record of the system: ${kind}`);
}

const what = flags.dir ? `the folder ${flags.dir}` : `what ${flags.ref} would publish`;
const work = mkdtempSync(join(tmpdir(), 'release-check-'));
try {
  // The committed files, as they would be published. Or a folder as it is.
  const tree = flags.dir ?? join(work, 'tree');
  if (!flags.dir) execFileSync('sh', ['-c', `mkdir -p "${tree}" && git archive "${flags.ref}" | tar -x -C "${tree}"`]);
  // A folder such as the built site has no src/site.ts. Then the one of this project counts.
  repository = repositoryOf(flags.dir ? dirname(import.meta.dirname) : tree);
  if (repository) notes.push(`The pages link to a public repository: ${repository.address}. Its name is let through where a part of the user name of this machine is looked for.`);
  scan(tree, '');
  const top = readdirSync(tree).sort();
  for (const name of ['MISSION_STATE.md', 'LAUNCH.md', 'CHECK_PROGRESS.md', 'verification', '.env', 'node_modules']) {
    if (top.includes(name)) problems.push(`${name} is in ${what}, and it is a private file or one that is made by a tool`);
  }
  if (!flags.dir) {
    for (const name of ['README.md', 'NOTICE.md', 'package.json']) if (!top.includes(name)) problems.push(`${name} is missing`);
    if (!top.includes('LICENSE')) notes.push('There is no LICENSE file. Without one, others may not reuse the code.');
    const contact = /contact: '([^']*)'/.exec(readFileSync(join(tree, 'src', 'site.ts'), 'utf8'))?.[1];
    notes.push(contact ? `The pages name a contact: ${contact}` : 'No contact is set in src/site.ts, so the pages show no way to send a correction.');
  }

  // Archives that are committed: the inside and the outside of each.
  for (const archive of walk(tree).filter((file) => /\.(tgz|tar\.gz)$/.test(file))) {
    const name = relative(tree, archive);
    const inside = join(work, name.replaceAll('/', '_'));
    execFileSync('sh', ['-c', `mkdir -p "${inside}" && tar -xzf "${archive}" -C "${inside}"`]);
    outside(archive, name);
    scan(inside, `${name}: `);
  }

  // The kit download, packed from these files the way the build packs it.
  if (!flags.dir && existsSync(join(tree, 'scripts', 'pack-kit.mjs'))) {
    // The script that packs it is the one of the commit. The packages it needs are the ones
    // that are installed in this folder.
    const installed = join(dirname(import.meta.dirname), 'node_modules');
    if (!existsSync(installed)) throw new Error('The packages of the project are not installed. Run npm ci first.');
    symlinkSync(installed, join(tree, 'node_modules'));
    execFileSync(process.execPath, [join(tree, 'scripts', 'pack-kit.mjs')], { stdio: 'ignore' });
    const packed = join(tree, 'public', 'reach-kit.tgz');
    const inside = join(work, 'kit');
    execFileSync('sh', ['-c', `mkdir -p "${inside}" && tar -xzf "${packed}" -C "${inside}"`]);
    outside(packed, 'the kit download');
    scan(inside, 'the kit download: ');
    // The kit must be whole: its read-only listing and tests work from the extraction.
    // The legacy runner refuses even --list outside macOS; the local check's listing is portable.
    const listing = process.platform === 'darwin' ? 'run.mjs' : 'check.mjs';
    try {
      execFileSync(process.execPath, [listing, '--list'], { cwd: join(inside, 'reach'), stdio: 'ignore' });
      execFileSync('sh', ['-c', `"${process.execPath}" --test test/*.test.mjs`], { cwd: join(inside, 'reach'), stdio: 'ignore' });
    } catch {
      problems.push(`the kit download does not run on its own: node ${listing} --list or its tests failed`);
    }
    if (listing === 'check.mjs') notes.push('On this platform the extracted local-check listing was tested; the legacy runner listing requires macOS.');
    notes.push(`The kit download holds ${walk(inside).length} files, all stored as owned by nobody.`);
    // The last smoke test of the download against real agents: is the code in the download
    // still the code that was tested then?
    const smokes = join(tree, 'reach', 'smoke');
    const last = existsSync(smokes) ? readdirSync(smokes).sort().at(-1) : null;
    if (last) {
      const tested = JSON.parse(readFileSync(join(smokes, last, 'summary.json'), 'utf8')).code ?? {};
      const now = (name) => (existsSync(join(inside, 'reach', name)) ? createHash('sha256').update(readFileSync(join(inside, 'reach', name))).digest('hex') : null);
      // The files of the local check have a record of their own, below.
      const isCode = (name) => !/^(README\.md|RUNS\.md|CHECK\.md|LICENSE|NOTICE\.md|results\/|check\.mjs|check\/|test\/check)/.test(name);
      const names = new Set([...Object.keys(tested), ...walk(join(inside, 'reach')).map((file) => relative(join(inside, 'reach'), file)).filter(isCode)]);
      const changed = [...names].filter((name) => tested[name] !== now(name));
      notes.push(
        changed.length === 0
          ? `The code in the kit download is the code that the smoke test of ${last} ran, all ${names.size} files.`
          : `The code in the kit download has changed since the smoke test of ${last}: ${changed.join(', ')}. Run npm run smoke again before it goes public.`,
      );
    } else {
      notes.push('There is no smoke test of the kit download on record in reach/smoke/.');
    }
    // The local check: is its code in the download the code that made the newest published
    // run? The report names a hash of these files, made the same way by check.mjs.
    // A published run can have reruns with later code next to it, in rerun-* folders.
    const runs = join(tree, 'reach', 'check-published');
    const read = (path) => ({ path: relative(tree, path), report: JSON.parse(readFileSync(join(path, 'report.json'), 'utf8')) });
    const reports = existsSync(runs)
      ? readdirSync(runs).flatMap((slug) => [read(join(runs, slug)), ...readdirSync(join(runs, slug)).filter((name) => name.startsWith('rerun-')).map((name) => read(join(runs, slug, name)))])
      : [];
    const newest = reports.sort((a, b) => b.report.run.started.localeCompare(a.report.run.started))[0];
    if (newest && existsSync(join(inside, 'reach', 'check.mjs'))) {
      const files = ['check.mjs', 'launch.mjs', 'check/probes.mjs', 'check/fixture.mjs', 'check/observe.mjs', 'check/report.mjs', `check/adapters/${newest.report.agent.id}.mjs`];
      const now = createHash('sha256').update(files.map((file) => readFileSync(join(inside, 'reach', file), 'utf8')).join('\n')).digest('hex').slice(0, 16);
      notes.push(
        now === newest.report.run.kitFiles
          ? `The code of the local check in the download is the code that made the run ${newest.report.run.id}, in ${newest.path}.`
          : `The code of the local check in the download has changed since the run ${newest.report.run.id}, in ${newest.path}. The run notes in reach/check-published must say what changed and why.`,
      );
    }
  }

  // The history that would go with it.
  const commits = flags.dir ? [] : git('rev-list', flags.ref).split('\n');
  if (flags.dir) throw null;
  const people = new Set(git('log', '--format=%an <%ae> / %cn <%ce>', flags.ref).split('\n'));
  notes.push(`${flags.ref} has ${commits.length} ${commits.length === 1 ? 'commit' : 'commits'}. Names that would be public with ${commits.length === 1 ? 'it' : 'them'} (author / committer): ${[...people].join('; ')}`);
  if (flags.single && commits.length !== 1) problems.push(`${flags.ref} has ${commits.length} commits. A first publication should be one commit with no history behind it.`);
  if (flags.single) {
    // Nothing of the working history may ride along: the one commit has no parent.
    if (git('rev-list', '--parents', '-n', '1', flags.ref).split(' ').length !== 1) problems.push(`${flags.ref} has a parent commit`);
    // The name and the address on the commit are chosen by whoever publishes, and are printed
    // above. They fail the check when they are a private word or the whole user name, home
    // folder, or name of this machine. A part of the user name does not count here, because
    // an account name on the web can be the same as the first part of a user name.
    const whole = machine.filter(([label]) => !label.startsWith('a part of'));
    for (const [label, value] of [...whole, ...words]) if (git('log', '-1', '--format=%B%an%ae%cn%ce', flags.ref).includes(value)) problems.push(`the commit itself names ${label}`);
  }
} catch (error) {
  // A folder has no history to look at, and the part about history is left by throwing nothing.
  if (error !== null) throw error;
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(`Looked at ${counts.files} files, ${Math.round(counts.bytes / 1024)} KB, in ${what}${flags.dir ? ' and the archives in it' : ', the archives in it, and the kit download'}.`);
console.log(`Fake secrets: ${counts.markers} markers, all in the shape the test makes.`);
for (const note of notes) console.log(`Note: ${note}`);
// What is printed must not give away what was found. A path or an address that holds the
// user name of this machine, a private word, or a secret is shown with that part left out.
const hidden = [...secrets, ...words, ...machine].sort((a, b) => b[1].length - a[1].length);
const safe = (text) => hidden.reduce((out, [what, value]) => out.replaceAll(value, `<${what}>`), text);
const found = [...new Set(problems.map(safe))];
for (const problem of found) console.error(`PROBLEM: ${problem}`);
console.log(found.length ? `${found.length} problems.` : 'No problems.');
process.exit(problems.length ? 1 : 0);
