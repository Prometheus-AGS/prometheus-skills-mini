import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PACK_ROOT, loadCapabilities, resolveProfile } from '../../platform/harness-profiles/profiles.mjs';
import { generatedCommandPattern } from './commands.mjs';
import { resolveGateState } from './state.mjs';
import { oracleEntries } from '../oracle-contract.mjs';

const regexText = text => text.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&');
function staticSettings(names, projectDir) {
  const { phaseDir, mode, gap } = resolveGateState({ projectDir });
  if (gap || mode !== 'enforce') return {};
  const file = path.join(phaseDir, 'adopted-contract.json');
  const packet = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const literal = (packet.boundaryPacket?.commands ?? []).map(command =>
    (typeof command === 'string' ? command.split(/\s+/) : command.argv).map(regexText).join('\\s+'));
  const generated = '(?i)(?:^|[;&|\\r\\n])\\s*(?:' + [generatedCommandPattern, ...literal].join('|') + ')';
  const tools = Object.fromEntries(names.map(name => [name, { always_deny: [{ pattern: generated }] }]));
  const paths = (packet.scenarioMatrix ?? []).flatMap(s => [
    ...oracleEntries(s).map(([name]) => name),
    ...Object.keys(packet.scenarioAdmission?.scenarios?.[s.id]?.checker?.runtimeInputs ?? {}),
  ]);
  const always_deny = [...new Set(paths)].map(file => ({ pattern: '(?:^|[/\\\\])' + file.split('/').map(regexText).join('[/\\\\]') + '$' }));
  if (always_deny.length) for (const tool of ['write_file', 'edit_file', 'delete_path', 'move_path']) tools[tool] = { always_deny };
  return { agent: { tool_permissions: { tools } } };
}

export function renderAdapter(harness, { projectDir = process.cwd(), version = 'v1' } = {}) {
  const selected = resolveProfile(loadCapabilities(), harness);
  if (!selected) throw new Error('Unknown harness profile.');
  const { id, profile } = selected;
  const json = value => JSON.stringify(value, null, 2);
  if (profile.toolBlocking.value === 'static-permissions') return json(staticSettings(profile.windowsShellTools.value, projectDir));
  if (profile.toolBlocking.value === 'plugin' && id === 'opencode') {
    const plugin = pathToFileURL(path.join(PACK_ROOT, 'lib', 'hooks', 'opencode-vlbv-plugin.mjs')).href;
    if (version === 'v2') return [
      'import { Plugin } from "@opencode/plugin";', 'import { beforeTool } from ' + JSON.stringify(plugin) + ';',
      'export default Plugin.define({ id: "prometheus.vlbv", async setup(ctx) {',
      '  await ctx.tool.hook("execute.before", event => beforeTool(ctx.location.directory, event.tool, event.input));',
      '} });',
    ].join('\n');
    return 'export { default } from ' + JSON.stringify(plugin) + ';';
  }
  if (profile.toolBlocking.value !== 'command-hook') return json({ harness: id, controlTier: 'runner-only' });
  // Codex's installed source is already rendered in its platform form. These
  // two harnesses load hooks/hooks.json directly through the package manager.
  if (id === 'claude-code' || id === 'codex') return json({ harness: id, manifest: path.join(PACK_ROOT, 'hooks', 'hooks.json') });
  const file = path.join(PACK_ROOT, 'scripts', 'hook-entry.mjs');
  if (!/^[a-zA-Z0-9._:/\\ ()-]+$/.test(file)) throw new Error('The fixed command-hook installation path contains shell metacharacters.');
  const command = 'node "' + file + '" --hook pretool-vlbv-gate --harness ' + id;
  if (id === 'kimi-code') return ['[[hooks]]', 'event = "PreToolUse"', 'command = ' + JSON.stringify(command), 'timeout = 5'].join('\n');
  if (id === 'qwen-code') return json({ hooks: { PreToolUse: [{ hooks: [{ type: 'command', command, timeout: 5 }] }] } });
  throw new Error('Command-hook protocol is unknown for ' + id);
}
