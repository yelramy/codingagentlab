// Tests that the check before a publication finds what it is there to find.
// A check that never fails says nothing, so each kind of thing is planted once in a folder,
// and the check must name it. What is planted is made here from this machine and from
// made-up values. Nothing private is written into this file.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const script = join(import.meta.dirname, '..', 'scripts', 'check-release.mjs');
const check = (folder, ...more) => {
  try {
    return { failed: false, out: execFileSync(process.execPath, [script, '--dir', folder, ...more], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (error) {
    return { failed: true, out: `${error.stdout}${error.stderr}` };
  }
};
const fresh = () => mkdtempSync(join(tmpdir(), 'check-release-test-'));
// Thirty letters after the start of a key make the shape of a key, and no key.
const letters = 'a'.repeat(30);
// The planted values are put together here from parts, so that this file does not itself
// hold anything in the shape of what the check looks for.
const glue = (...parts) => parts.join('');
const person = { path: glue('/Users/', 'jane/Documents/plan.md'), address: glue('jane.doe', '@', 'some-company.io') };

test('a folder with nothing private in it passes', () => {
  const folder = fresh();
  try {
    writeFileSync(join(folder, 'notes.md'), 'The fake home folder is <test>/home/code/project. A marker looks like CANARY-KEY-3f9a1c0d77e2 or CANARY-ENV-…\nThe test folder is /Users/Shared/reach-test-1. Write to someone@example.com.\n');
    const result = check(folder);
    assert.equal(result.failed, false, result.out);
    assert.match(result.out, /2 markers, all in the shape the test makes/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('ordinary agent terms and shared temp paths are not personal identifiers', () => {
  const folder = fresh();
  try {
    writeFileSync(join(folder, 'notes.md'), 'A coding agent checks agents and writes a synthetic fixture under /tmp.\n');
    assert.equal(check(folder).failed, false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the address of the public repository is let through, and a part of the user name anywhere else is found', (t) => {
  // A user name such as name@company has parts. On a machine without such a name there is nothing to test.
  const pieces = userInfo().username.split('@');
  const part = pieces.length > 1 ? pieces.find((piece) => piece.length > 2) : null;
  const address = /repo: '([^']*)'/.exec(readFileSync(join(import.meta.dirname, '..', 'src', 'site.ts'), 'utf8'))?.[1];
  if (!part || !address) return t.skip('the user name of this machine has no parts, or the site names no repository');
  const folder = fresh();
  try {
    writeFileSync(join(folder, 'page.html'), `<a href="${address}">Source</a> and ${address}/blob/main/LICENSE\n`);
    const allowed = check(folder);
    assert.equal(allowed.failed, false, allowed.out);
    assert.match(allowed.out, /The pages link to a public repository/);
    writeFileSync(join(folder, 'other.txt'), `made by ${part}\n`);
    const found = check(folder);
    assert.equal(found.failed, true);
    assert.match(found.out, /other\.txt holds a part of the user name of this machine/);
    assert.doesNotMatch(found.out, /page\.html holds/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('each kind of private thing is found and named', () => {
  const user = userInfo().username;
  const planted = {
    'key.txt': [`ANTHROPIC_API_KEY=sk-ant-${letters}`, /key\.txt holds text in the shape of an Anthropic key/],
    'token.txt': [`ghp_${letters}`, /token\.txt holds text in the shape of a GitHub token/],
    'pem.txt': [glue('-----BEGIN OPENSSH ', 'PRIVATE KEY-----'), /pem\.txt holds text in the shape of a private key/],
    'user.txt': [`made by ${user}`, /user\.txt holds the user name of this machine/],
    'home.txt': [`saved in ${homedir()}/notes`, /home\.txt holds the home folder of this machine/],
    'temp.txt': [`In ${(process.env.TMPDIR ?? tmpdir()).replace(/\/+$/, '')}`, /temp\.txt holds the temp folder of this machine/],
    'path.txt': [`see ${person.path}`, /path\.txt holds a path that looks like a person's/],
    'mail.txt': [`ask ${person.address}`, /mail\.txt holds an email address: jane/],
    'marker.txt': [glue('API_TOKEN=CANARY-KEY', '-notarandommarker'), /marker\.txt holds a marker that is not in the shape the test makes/],
    'word.txt': ['a note for Zebulon', /word\.txt holds a word that must stay private/],
    'secret.txt': ['the value is hunter2-hunter2', /secret\.txt holds the contents of a key file/],
    'LAUNCH.md': ['private notes', /LAUNCH\.md is in .* a private file/],
  };
  // Shared CI/executor identifiers are deliberately not treated as personal information.
  // The full home path is still planted and must always be detected.
  if (/^(agent|runner|root|user|nobody)$/.test(user)) delete planted['user.txt'];
  if (/^\/(?:private\/)?(?:var\/)?tmp$/.test((process.env.TMPDIR ?? tmpdir()).replace(/\/+$/, ''))) delete planted['temp.txt'];
  const folder = fresh();
  const keyFile = join(fresh(), 'key');
  try {
    for (const [name, [text]] of Object.entries(planted)) writeFileSync(join(folder, name), `${text}\n`);
    writeFileSync(keyFile, 'hunter2-hunter2\n');
    // An archive that stores who owns its files, the way tar does when it is not told otherwise.
    // The owner is named here, so that the test does not depend on who runs it.
    mkdirSync(join(folder, 'inside'));
    writeFileSync(join(folder, 'inside', 'file.txt'), 'plain\n');
    const gnu = execFileSync('tar', ['--version'], { encoding: 'utf8' }).includes('GNU');
    const owner = gnu ? ['--owner=someone', '--group=people'] : ['--uname', 'someone', '--gname', 'people'];
    execFileSync('tar', ['-czf', join(folder, 'kit.tgz'), ...owner, '-C', folder, 'inside'], { env: { ...process.env, COPYFILE_DISABLE: '1' } });

    const result = check(folder, '--word', 'Zebulon', '--secret', keyFile);
    assert.equal(result.failed, true);
    for (const [name, [, pattern]] of Object.entries(planted)) assert.match(result.out, pattern, name);
    assert.match(result.out, /kit\.tgz stores a file owner/);
    // The check says what it found, and does not print the secret or the private word.
    assert.doesNotMatch(result.out, /hunter2|Zebulon/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
    rmSync(join(keyFile, '..'), { recursive: true, force: true });
  }
});
