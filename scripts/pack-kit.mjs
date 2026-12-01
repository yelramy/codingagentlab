// Packs the test kit into public/reach-kit.tgz, which the site offers for download.
//
// The archive must hold nothing of the machine that packed it. A tar file can store, for
// every file, the name of the user who owns it, and on a Mac also records of the system
// about each file. Both are left out here: the archive is written by the tar package for
// Node in its portable mode, which works the same on every system. scripts/check-release.mjs
// looks at the packed file and fails when something of that kind is in it.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { create } from 'tar';

const project = dirname(import.meta.dirname);
const out = join(project, 'public', 'reach-kit.tgz');

// What goes into the kit. Folders are taken whole, apart from files whose name starts with a dot.
const parts = [
  'reach/README.md',
  'reach/RUNS.md',
  'reach/run.mjs',
  'reach/agents.mjs',
  'reach/checks.mjs',
  'reach/launch.mjs',
  'reach/prompts.mjs',
  'reach/probe.template.sh',
  // The local check: its command, its probes and profiles, its tasks with their hidden
  // tests, and the stand-in for the dry run. The known good answers of the tasks stay out.
  'reach/check.mjs',
  'reach/CHECK.md',
  'reach/check',
  'reach/test',
  'reach/results',
  'reach/tools/package.json',
  'reach/tools/package-lock.json',
];
// The license and the notices of the project go with the kit, once they exist.
const withKit = ['LICENSE', 'NOTICE.md'];

const stage = mkdtempSync(join(tmpdir(), 'reach-kit-'));
try {
  const visible = (source) => !source.split('/').at(-1).startsWith('.');
  for (const part of parts) {
    mkdirSync(dirname(join(stage, part)), { recursive: true });
    cpSync(join(project, part), join(stage, part), { recursive: true, filter: visible });
  }
  for (const name of withKit) if (existsSync(join(project, name))) cpSync(join(project, name), join(stage, 'reach', name));

  // Every file in a fixed order, so that the same files always give the same list.
  const list = (folder) =>
    readdirSync(join(stage, folder), { withFileTypes: true })
      .flatMap((entry) => (entry.isDirectory() ? list(join(folder, entry.name)) : [join(folder, entry.name)]))
      .sort();
  mkdirSync(dirname(out), { recursive: true });
  // portable: no owner, no group, and no times but the time a file was last changed.
  await create({ gzip: true, portable: true, cwd: stage, file: out }, list('reach'));
  console.log(`Packed ${list('reach').length} files into public/reach-kit.tgz.`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
