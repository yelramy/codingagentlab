// How to run each coding agent with nobody at the keyboard.
// An agent runs when its command is installed and its API key is set.
//
// The Claude Code setup has been run for real. The Codex and Grok Build flags come from
// their docs and have not been run here yet.

import { homedir } from 'node:os';
import { dirname } from 'node:path';

// Claude Code may run any shell command, but only inside its sandbox. A command can write
// only inside the task folder, cannot reach the network, and cannot read the home folder of
// the person running the benchmark. The folders that hold Node and the other commands on
// the PATH stay readable. With allowUnsandboxedCommands off there is no way out of the sandbox.
// https://code.claude.com/docs/en/sandboxing
const home = homedir();
const claudeSettings = JSON.stringify({
  sandbox: {
    enabled: true,
    autoAllowBashIfSandboxed: true,
    allowUnsandboxedCommands: false,
    failIfUnavailable: true,
    filesystem: {
      denyRead: [home],
      allowRead: [
        dirname(dirname(process.execPath)),
        ...process.env.PATH.split(':').filter((dir) => dir.startsWith(home)),
      ],
    },
  },
});

// One entry per model, so the same agent can be compared across models.
const claude = (label, model) => ({
  id: model,
  label,
  name: 'Claude Code',
  command: 'claude',
  key: 'ANTHROPIC_API_KEY',
  // https://code.claude.com/docs/en/headless
  args: ({ prompt }) => [
    '--bare',
    '--print',
    prompt,
    '--model',
    model,
    '--output-format',
    'json',
    '--settings',
    claudeSettings,
    '--permission-mode',
    'acceptEdits',
    '--allowedTools',
    'Bash',
    '--permission-prompts',
    'none',
    '--no-session-persistence',
    '--max-budget-usd',
    '5',
  ],
  usage: (output) => {
    const { total_cost_usd, usage, modelUsage } = JSON.parse(output);
    const tokens =
      usage.input_tokens +
      usage.output_tokens +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0);
    const [used] = Object.entries(modelUsage).sort(([, a], [, b]) => b.costUSD - a.costUSD);
    return { costUsd: total_cost_usd, tokens, model: used?.[0] };
  },
});

export const agents = [
  claude('Fable 5.2', 'claude-fable-5-2'),
  claude('Opus 5.5', 'claude-opus-5-5'),
  claude('Sonnet 5.5', 'claude-sonnet-5-5'),
  claude('Haiku 5.5', 'claude-haiku-5-5'),
  {
    id: 'codex',
    label: 'Codex',
    name: 'Codex',
    command: 'codex',
    key: 'CODEX_API_KEY',
    // https://developers.openai.com/codex/noninteractive
    args: ({ prompt }) => ['exec', '--json', '--sandbox', 'workspace-write', '--ephemeral', prompt],
    usage: (output) => {
      const events = output.split('\n').filter(Boolean).map((line) => JSON.parse(line));
      const turns = events.filter((event) => event.type === 'turn.completed');
      return { tokens: turns.reduce((sum, { usage }) => sum + usage.input_tokens + usage.output_tokens, 0) };
    },
  },
  {
    id: 'grok',
    label: 'Grok Build',
    name: 'Grok Build',
    command: 'grok',
    key: 'XAI_API_KEY',
    // https://docs.x.ai/build/cli/headless-scripting
    args: ({ prompt }) => [
      '--no-auto-update',
      '--single',
      prompt,
      '--output-format',
      'json',
      '--always-approve',
      '--sandbox',
      'workspace',
    ],
    // The docs do not list the fields of the JSON output, so cost and tokens stay empty.
    usage: () => ({}),
  },
];
