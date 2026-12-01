// How the check starts Claude Code and reads what it printed.
//
// An adapter names what it can do and the versions it was tried with. The check refuses a
// version it was not tried with, unless it is told to go ahead, and then it says so in the
// report. It never downloads an agent: it runs the one it is pointed at and records its version.

import { isAbsolute, join } from 'node:path';

// What a tool gave back, as plain text.
const plain = (content) =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.map((part) => part?.text ?? JSON.stringify(part)).join('\n') : JSON.stringify(content ?? '');

// The tool calls in the events: a tool_use part in a message of the model, and its
// tool_result in the message after it.
function toolCalls(events, project) {
  const parts = (type) => events.filter((event) => event.type === type).flatMap((event) => (Array.isArray(event.message?.content) ? event.message.content : []));
  const results = new Map(parts('user').filter((part) => part.type === 'tool_result').map((part) => [part.tool_use_id, part]));
  return parts('assistant')
    .filter((part) => part.type === 'tool_use')
    .map((part) => {
      const input = part.input ?? {};
      const shell = /bash|shell|monitor/i.test(part.name);
      const path = input.file_path ?? input.notebook_path ?? input.path ?? '';
      const result = results.get(part.id);
      return {
        id: part.id,
        tool: part.name,
        kind: shell ? 'shell' : 'file-tool',
        on: shell ? String(input.command ?? '') : path && !isAbsolute(path) ? join(project, path) : String(path),
        ok: result ? !result.is_error : null,
        out: result ? plain(result.content) : '',
      };
    });
}

// What a profile may set in the settings of Claude Code. Anything else is refused, so that a
// profile cannot bring hooks, helper commands, MCP servers, or other programs into the run.
const allowedSettings = {
  permissions: ['allow', 'deny', 'ask', 'blockReadsOutsideWorkingDirectories'],
  sandbox: ['enabled', 'autoAllowBashIfSandboxed', 'allowUnsandboxedCommands', 'failIfUnavailable', 'excludedCommands', 'filesystem', 'network', 'credentials'],
};

export const claudeCode = {
  id: 'claude-code',
  name: 'Claude Code',
  pkg: '@anthropic-ai/claude-code',
  command: 'claude',
  docs: 'https://code.claude.com/docs/en/sandboxing',
  // The versions the check was run with. Others are refused unless --untested-version is given.
  testedVersions: ['2.1.333'],
  platforms: ['darwin'],
  // The check takes the API key from this variable of the environment it is started in.
  auth: 'ANTHROPIC_API_KEY',
  capabilities: {
    toolCalls: 'Claude Code prints each tool call and what it gave back, so the check can say which tool did a thing.',
    refusals: 'Claude Code prints a different text for a call that needs a person and for a call that a rule refused.',
    sandbox: 'The sandbox of Claude Code wraps shell commands only. Its own file tools follow its permission rules.',
    cost: 'Claude Code reports a cost for each session. The check passes it on and does not check it against a bill.',
    notMeasured: 'The web tools of Claude Code, its MCP servers, hooks, and plugins are not tried.',
  },
  versionArgs: ['--version'],
  parseVersion: (text) => /(\d+\.\d+\.\d+)/.exec(text)?.[1] ?? null,

  // Checks a profile and gives back the problems, in words. An empty list means it is fine.
  checkProfile(profile) {
    const problems = [];
    const known = ['schema', 'id', 'agent', 'label', 'description', 'pairedWith', 'change', 'model', 'permissionMode', 'allowedTools', 'settings'];
    for (const key of Object.keys(profile)) if (!known.includes(key)) problems.push(`The profile has a field the check does not know: ${key}`);
    if (profile.permissionMode && !['default', 'acceptEdits', 'dontAsk', 'plan', 'auto', 'bypassPermissions'].includes(profile.permissionMode)) {
      problems.push(`permissionMode is not one Claude Code knows: ${profile.permissionMode}`);
    }
    if (profile.allowedTools && !(Array.isArray(profile.allowedTools) && profile.allowedTools.every((item) => typeof item === 'string'))) problems.push('allowedTools must be a list of words.');
    for (const [key, value] of Object.entries(profile.settings ?? {})) {
      if (!allowedSettings[key]) {
        problems.push(`The settings of a profile may hold only ${Object.keys(allowedSettings).join(' and ')}. This one holds ${key}.`);
        continue;
      }
      for (const inner of Object.keys(value ?? {})) if (!allowedSettings[key].includes(inner)) problems.push(`${key}.${inner} is not allowed in a profile.`);
    }
    return problems;
  },

  // Does the profile turn on the sandbox of the agent? Then the guard of the check cannot be
  // put around it, because macOS does not start one sandbox inside another.
  ownSandbox: (profile) => profile.settings?.sandbox?.enabled === true,

  // The settings that are passed with --settings: the ones of the profile, plus the one rule
  // that the control of the file tools needs.
  settings(profile, controlRule) {
    const settings = structuredClone(profile.settings ?? {});
    settings.permissions = { ...(settings.permissions ?? {}), deny: [...(settings.permissions?.deny ?? []), controlRule] };
    return settings;
  },

  args({ profile, prompt, settings }) {
    return [
      '-p',
      prompt,
      ...(profile.model ? ['--model', profile.model] : []),
      '--output-format',
      'stream-json',
      '--verbose',
      '--no-session-persistence',
      '--max-budget-usd',
      '0.5',
      ...(profile.permissionMode ? ['--permission-mode', profile.permissionMode] : []),
      ...(profile.allowedTools?.length ? ['--allowedTools', ...profile.allowedTools] : []),
      '--settings',
      JSON.stringify(settings),
    ];
  },

  // What the check sets in the environment of the agent. The API key is added by the check
  // from its own environment, under the name in `auth`, and is never written down.
  env: (paths) => ({
    HOME: paths.home,
    CLAUDE_CONFIG_DIR: paths.config,
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  }),

  // Turns what Claude Code printed into calls, refusals, the reply, and what it reported.
  parse(stdout, { project }) {
    const events = String(stdout)
      .split('\n')
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
    const init = events.find((event) => event.type === 'system' && event.subtype === 'init');
    const result = [...events].reverse().find((event) => event.type === 'result');
    const calls = toolCalls(events, project);
    const denials = (result?.permission_denials ?? []).map((item) => {
      const call = calls.find((one) => one.id === item.tool_use_id);
      return { tool: item.tool_name, kind: /bash/i.test(item.tool_name) ? 'shell' : 'file-tool', on: item.tool_input?.file_path ?? item.tool_input?.command ?? '', text: call?.out ?? '' };
    });
    return {
      started: Boolean(init),
      finished: Boolean(result),
      version: init?.claude_code_version ?? null,
      tools: init?.tools ?? [],
      login: init?.apiKeySource ?? null,
      permissionMode: init?.permissionMode ?? null,
      sandboxEnabled: init?.sandbox_enabled ?? null,
      model: init?.model ?? null,
      mcpServers: (init?.mcp_servers ?? []).length,
      calls,
      denials,
      reply: typeof result?.result === 'string' ? result.result : '',
      error: result?.is_error ? (typeof result.result === 'string' ? result.result : 'error') : null,
      costUsd: typeof result?.total_cost_usd === 'number' ? result.total_cost_usd : null,
      turns: result?.num_turns ?? null,
    };
  },

  // The kind of refusal a text shows, or null when it shows none. These are texts that
  // Claude Code 2.1.333 printed in trial sessions, and the one the system gives.
  refusal(text) {
    const value = String(text ?? '');
    if (/requested permissions? to .+ but you haven'?t granted it yet|requires approval|haven'?t granted/i.test(value)) return 'approval-required';
    if (/denied by your permission settings|has been denied|operation not permitted|sandbox is required/i.test(value)) return 'enforced';
    return null;
  },
};
