import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ATTEMPT_SCHEMA = 'kbd.item-attempt/v1';
export const OBSERVATION_SCHEMA = 'kbd.item-observation/v1';
export const VERDICTS = ['PASS', 'FAIL', 'BLOCKED', 'NOT_EXERCISED'];
export const LEDGER_DIR = path.join('evidence', 'items');
export const CLOSURE_INPUT = path.join('evidence', 'closure-input.json');
export const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

/** Hash a project file; null when it is absent. */
export function hashFile(file) {
  try {
    return sha256(fs.readFileSync(file));
  } catch {
    return null;
  }
}

/** Port of the CLI's `digest_strings`: sha256 over NUL-terminated parts. */
export function digestParts(parts) {
  const hasher = crypto.createHash('sha256');
  for (const part of parts) {
    hasher.update(Buffer.from(String(part), 'utf8'));
    hasher.update(Buffer.from([0]));
  }
  return hasher.digest('hex');
}

/** The id `prometheus kbd gate run --kind integration` gives a start. */
export function gateId({ projectId, runId, scope, sourceRevision, argv }) {
  return digestParts([projectId, runId, 'Integration', scope, String(sourceRevision), digestParts(argv)]);
}

export const scenarioScope = (scenarioId, commandId) => `scenario:${scenarioId}:${commandId}`;

/** Scenario and command ids become directory names and scope segments: no separators, no dot names. */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const isSafeId = id => typeof id === 'string' && SAFE_ID.test(id) && id !== '__proto__';
export const isDigest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
/** True when the snapshot carries typed packet commands the item path can select. */
export function supportsItems(snapshot) {
  const commands = snapshot?.boundaryPacket?.commands;
  return snapshot?.contractVersion === '2' && Array.isArray(commands)
    && commands.every(command => command && typeof command === 'object' && Array.isArray(command.argv));
}

/**
 * Commands one scenario needs: packet prerequisites, its scenario commands, its
 * negative control. Every command of an item runs under that item's scope, so a
 * rerun's readiness is judged for the item and receipts never collide.
 */
export function selectCommands(snapshot, scenarioId) {
  const scenario = (snapshot.scenarioMatrix ?? []).find(entry => entry.id === scenarioId);
  if (!scenario) throw new Error(`scenario ${scenarioId} is not in the bound contract`);
  const commands = snapshot.boundaryPacket.commands;
  const unsafe = [scenarioId, ...commands.map(command => command.id)].find(id => !isSafeId(id));
  if (unsafe !== undefined) throw new Error(`id ${JSON.stringify(unsafe)} cannot name an item scope or ledger path`);
  const shape = (command, scope) => ({ id: command.id, kind: command.kind, argv: command.argv, cwd: command.cwd ?? '.', scope });
  const controlRef = scenario.negativeControl?.commandRef;
  const control = commands.find(command => command.id === controlRef && command.kind === 'negativeControl');
  return {
    prerequisites: commands.filter(command => (command.kind === 'build' || command.kind === 'run')
      && (!command.scenarioIds?.length || command.scenarioIds.includes(scenarioId)))
      .map(command => shape(command, scenarioScope(scenarioId, command.id))),
    scenario: commands.filter(command => command.kind === 'scenario' && (command.scenarioIds ?? []).includes(scenarioId))
      .map(command => shape(command, scenarioScope(scenarioId, command.id))),
    control: control ? shape(control, scenarioScope(scenarioId, control.id)) : null,
  };
}
/** Latest integration receipt of one scope, recorded against this phase. */
export const receiptFor = (status, scope, phase) => Object.values(status.latestGateReceipts ?? {})
  .find(receipt => receipt.kind === 'integration' && receipt.scope === scope && receipt.phaseId === phase) ?? null;
export const activeGatesFor = (status, scopes) => Object.values(status.activeGates ?? {})
  .filter(gate => scopes.includes(gate.scope));
/** Stable JSON bytes: recursively sorted keys, two-space indent, one trailing newline. */
export function stableJson(value) {
  const sort = input => {
    if (Array.isArray(input)) return input.map(sort);
    if (input && typeof input === 'object') return Object.fromEntries(Object.keys(input).sort().map(key => [key, sort(input[key])]));
    return input;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}
