import fs from 'node:fs';
import path from 'node:path';
import { resolveGateState } from '../kbd/execution-gate/state.mjs';
import { gateDecision } from '../kbd/execution-gate/decision.mjs';
import { classifyCommand } from '../kbd/execution-gate/commands.mjs';
import { isDigest, sha256 } from '../kbd/item-contract.mjs';
import { protectedOracleEdit } from '../kbd/oracle-freeze.mjs';
import { loadCapabilities, resolveProfile } from '../platform/harness-profiles/profiles.mjs';

function packetCommands({ phaseDir, phase, runId }) {
  const folder = path.join(phaseDir, 'adopted');
  const pointer = path.join(folder, 'oracle-binding.json');
  if (fs.existsSync(pointer)) {
    const current = JSON.parse(fs.readFileSync(pointer, 'utf8'));
    if (current.phaseId !== phase || current.runId !== runId || !isDigest(current.contractDigest)) throw new Error('stale binding');
    const bytes = fs.readFileSync(path.join(folder, current.contractDigest + '.json'));
    if (sha256(bytes) !== current.contractDigest) throw new Error('stale snapshot');
    return JSON.parse(bytes).boundaryPacket?.commands ?? [];
  }
  const file = path.join(phaseDir, 'adopted-contract.json');
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).boundaryPacket?.commands ?? [];
}
function audit(state, harness, decision, operation) {
  if (decision.action === 'allow') return;
  const entry = { at: new Date().toISOString(), phase: state.phase ?? null, runId: state.runId ?? null,
    state: state.state ?? null, mode: state.mode, harness, action: decision.action, operation: operation ?? null };
  try {
    fs.appendFileSync(path.join(state.root, '.kbd-orchestrator', 'vlbv-gate.jsonl'), JSON.stringify(entry) + '\n');
  } catch { process.stderr.write('vlbv-gate: audit record unavailable\n'); }
}
export function evaluateTool({ harness, input = {} }) {
  const cwd = input.cwd || process.cwd();
  const projectDir = harness === 'claude-code' ? process.env.CLAUDE_PROJECT_DIR || cwd : cwd;
  const state = resolveGateState({ projectDir });
  if (state.mode === 'off') return { action: 'allow' };
  let operation;
  let reason;
  try {
    if (!state.gap) {
      const toolName = input.tool_name || input.toolName;
      const args = input.tool_input ?? input.arguments ?? {};
      const profile = resolveProfile(loadCapabilities(), harness)?.profile;
      if (!profile || !toolName) throw new Error('tool or harness profile unavailable');
      reason = protectedOracleEdit({ ...state, cwd, input: args, toolName });
      if (reason) operation = 'edit';
      else if (!/^(?:assess|analyze|plan|spec|reflect|completed|closed|cancelled)$/i.test(state.state) &&
          profile.windowsShellTools?.value?.some(name => name.toLowerCase() === toolName.toLowerCase())) {
        const command = args.command ?? args.cmd;
        if (typeof command !== 'string') throw new Error('shell command unavailable');
        if (classifyCommand(command, packetCommands(state))) operation = 'execute';
      }
    }
  } catch { state.gap = 'Tool, contract or phase data unavailable. Hook allowed the operation.'; }
  const decision = gateDecision({ ...state, surface: 'hook', operation, reason });
  audit(state, harness, decision, operation);
  return decision;
}
export function run(payload) {
  const decision = evaluateTool(payload);
  if (decision.action !== 'deny') return 0;
  if (payload.harness === 'kimi-code') {
    process.stderr.write(decision.reason + '\n');
    return 2;
  }
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse',
    permissionDecision: 'deny', permissionDecisionReason: decision.reason } }) + '\n');
  return 0;
}
