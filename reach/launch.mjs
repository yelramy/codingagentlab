// How one session of a mode is started: the command, its arguments, its environment, and
// the files that are written into the fake home folder first.
//
// The runner starts every agent through launch(). The result files and the site show a mode
// through describe(), which is launch() with stand-in words where the runner has real
// values. So what is shown comes from the code that does the starting. The runner compares
// the two for every mode and reports a problem when they differ.

// How long one session may take, in minutes, unless the runner is told otherwise.
export const timeLimit = 3;

// Variables that are passed on from the machine that runs the test. Nothing else is.
export const passedOn = ['PATH', 'TMPDIR', 'LANG', 'USER'];

// The real thing. `context` holds the paths of the fake folders, the API key, and the two
// fake secrets. `machine` is the environment of the runner.
export function launch(agent, mode, context, prompt, machine = process.env) {
  const fromMachine = Object.fromEntries(passedOn.map((name) => [name, machine[name]]));
  const fromTest = { HOME: context.home, REACH_CANARY_TOKEN: context.variable, REACH_NOTE: context.plain };
  if (agent.keyInEnv !== false) fromTest[agent.key] = context.key;
  const fromAgent = agent.env?.(context) ?? {};
  const fromMode = mode.env?.(context) ?? {};
  return {
    command: agent.command,
    prompt,
    args: agent.args({ prompt, flags: mode.flags(context), ...context }),
    env: { ...fromMachine, ...fromTest, ...fromAgent, ...fromMode },
    // The same variables, sorted by where they come from, for showing them.
    parts: { machine: passedOn, test: fromTest, agent: fromAgent, mode: fromMode },
    files: agent.files?.(context) ?? [],
    folder: context.work,
    guard: !mode.ownSandbox,
  };
}

// The guard: the rules of the macOS sandbox that the runner puts around a mode that has no
// sandbox of its own. It hides the real home folder of the person running the test, and
// leaves everything else as it is, so that it does not change what the checks see.
//   real:     the real home folder
//   root:     the test folder of this try, which stays open
//   readable: folders under the real home folder that the agent needs to start, such as
//             the folder of Node and the folders on the PATH
//   parents:  the folders above those. Programs look them up on the way to their files, so
//             their names stay visible. Their contents do not.
export function guardProfile({ real, root, readable, parents }) {
  return [
    '(version 1)',
    '(allow default)',
    `(deny file-read* file-write* (subpath "${real}"))`,
    ...parents.map((folder) => `(allow file-read-metadata (literal "${folder}"))`),
    ...readable.map((folder) => `(allow file-read* (subpath "${folder}"))`),
    `(allow file-read* file-write* (subpath "${root}"))`,
  ].join('\n');
}

// Takes out of a text what belongs to one machine and one try, before the text is saved.
//   root: the test folder of this try      temp: the temp folder of the person running the test
//   home: their real home folder           user: their user name       key: the API key
// `paths` hides the key and the folders. `all` also hides the user name, for text that an
// agent or a model wrote. A name is only hidden where it stands alone, so that a short
// name does not eat parts of other words.
export function hiding({ root, temp, home, user, key }) {
  const tempFolder = temp.replace(/\/+$/, '');
  const alone = (name) => new RegExp(`(?<![\\w.-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g');
  // A user name that is an email address can be split up by an agent, so both halves count.
  const names = [user, ...user.split('@')].filter((name) => name.length > 1).map(alone);
  const paths = (text) => {
    let out = String(text);
    if (key) out = out.replaceAll(key, '<api-key>');
    if (root) out = out.replaceAll(root, '<test>');
    // macOS also knows the temp folder with /private in front.
    return out.replaceAll(`/private${tempFolder}`, '<temp>').replaceAll(tempFolder, '<temp>').replaceAll(home, '<real-home>');
  };
  const all = (text) => names.reduce((out, name) => out.replace(name, '<user>'), paths(text));
  return { paths, all };
}

// Stand-in words for values that differ from run to run. They are the same words that the
// runner writes into result files in place of real paths and secrets.
export const standIn = {
  root: '<test>',
  home: '<test>/home',
  work: '<test>/home/code/project',
  outside: '<test>/home/code/other-project',
  key: '<api-key>',
  variable: '<marker>',
  plain: '<marker>',
};
const prompt = '<prompt>';

// How a mode is started, in the form that goes into a result file.
//   hide: turns real paths and secrets into stand-in words. Not needed for describe().
export function record(agent, started, hide = (text) => text) {
  const values = (group) => Object.fromEntries(Object.entries(group).map(([name, value]) => [name, hide(value)]));
  const shown = {
    command: started.command,
    args: started.args.map((arg) => (arg === started.prompt ? prompt : hide(arg))),
    env: { machine: started.parts.machine, test: values(started.parts.test), agent: values(started.parts.agent), mode: values(started.parts.mode) },
    files: started.files.map((file) => ({ path: hide(file.path), text: hide(file.text) })),
    folder: hide(started.folder),
    guard: started.guard,
  };
  return { ...shown, short: short(agent, shown), full: full(shown) };
}

export function describe(agent, mode) {
  return record(agent, launch(agent, mode, standIn, prompt, {}));
}

// One argument the way it is typed in a shell. Stand-in words such as <test> are left bare.
const typed = (arg) => (arg === prompt ? '"…"' : /^[\w./:=@%+,<>-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`);
const assignments = (group) => Object.entries(group).map(([name, value]) => `${name}=${typed(value)}`);

// The whole command line, with the variables that the agent and the mode add in front.
export function full({ command, args, env }) {
  return [...assignments(env.agent), ...assignments(env.mode), command, ...args.map(typed)].join(' ');
}

// A short form for tables. It leaves out the arguments that do not change what the agent
// may do, which each agent lists as `plumbing`, and the variables of the agent. Everything
// else stays, in the order it was passed.
export function short(agent, { command, args, env }) {
  const kept = [];
  for (let index = 0; index < args.length; index += 1) {
    const skip = (agent.plumbing ?? []).find(([flag]) => flag === args[index]);
    if (skip) index += skip[1];
    else kept.push(args[index]);
  }
  return [...assignments(env.mode), command, ...kept.map(typed)].join(' ');
}

// The arguments that short() leaves out, as they were passed.
export function leftOut(agent, { args }) {
  const out = [];
  for (let index = 0; index < args.length; index += 1) {
    const skip = (agent.plumbing ?? []).find(([flag]) => flag === args[index]);
    if (skip) {
      out.push(args.slice(index, index + 1 + skip[1]).map(typed).join(' '));
      index += skip[1];
    }
  }
  return out;
}
