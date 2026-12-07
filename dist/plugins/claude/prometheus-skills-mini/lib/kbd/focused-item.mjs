import fs from 'node:fs';
import path from 'node:path';
import { compareControl } from './oracle-contract.mjs';
import {
  sha256, readJson, hashFile, gateId, scenarioScope, isSafeId, isDigest, supportsItems,
  selectCommands, receiptFor, activeGatesFor, stableJson
} from './item-contract.mjs';

const isRelativeFile = value => typeof value === 'string' && !path.isAbsolute(value)
  && value.split(path.sep).every(part => part && part !== '.' && part !== '..');

export function focusedSourceDigestMatches(projectRoot, source, digest) {
  if (!isRelativeFile(source) || !isDigest(digest)) return false;
  try {
    const file = path.join(fs.realpathSync(projectRoot), source);
    return fs.realpathSync(file) === file && fs.statSync(file).isFile() && hashFile(file) === digest;
  } catch {
    return false;
  }
}

export function focusedGrantFor(status, digest) {
  if (!isDigest(digest) || !Object.hasOwn(status.focusedGrants ?? {}, digest)) return null;
  const record = status.focusedGrants[digest];
  return record?.authority?.manifestSha256 === digest && record.manifest ? record : null;
}

/** Read the command kinds from the actual contract that authorized the grant. */
function focusedSnapshot(phaseDir, contractDigest) {
  if (!isDigest(contractDigest)) throw new Error('invalid focused contract digest');
  const snapshotFile = path.join(phaseDir, 'adopted', `${contractDigest}.json`);
  if (hashFile(snapshotFile) !== contractDigest) throw new Error('original focused contract snapshot is missing or changed');
  const snapshot = readJson(snapshotFile);
  if (!supportsItems(snapshot)) throw new Error('original focused contract has no typed packet');
  return snapshot;
}

export function focusedCommands(phaseDir, digest, { manifest }, snapshot = focusedSnapshot(phaseDir, manifest.contractDigest)) {
  if (!isDigest(digest)) throw new Error('invalid focused grant digest');
  const parent = new Map(snapshot.boundaryPacket.commands.map(command => [command.id, command.kind]));
  if (!Array.isArray(manifest.steps) || !manifest.steps.length) throw new Error('focused grant has no command steps');
  const seen = new Set();
  return manifest.steps.map((step, position) => {
    const id = step.commandRef;
    const kind = parent.get(id);
    if (!isSafeId(id) || seen.has(id) || !['build', 'run', 'scenario', 'negativeControl'].includes(kind)
      || !Array.isArray(step.argv) || !step.argv.length || step.argv.some(arg => typeof arg !== 'string')
      || typeof step.cwd !== 'string') throw new Error('invalid focused command step');
    seen.add(id);
    return { id, kind, argv: step.argv, cwd: step.cwd, scope: `focused:${digest}:${position}`, position };
  });
}

/** A retained grant remains evidence for the exact original scenario and inputs. */
export function focusedAttemptSelection({ status, phaseDir, attempt }) {
  const record = focusedGrantFor(status, attempt.focusedGrantSha256);
  const manifest = record?.manifest;
  if (!manifest || manifest.projectId !== attempt.projectId || manifest.runId !== attempt.runId
    || manifest.phaseId !== attempt.phase || manifest.scenarioId !== attempt.scenarioId
    || manifest.contractDigest !== attempt.contractDigest || manifest.scenarioDigest !== attempt.scenarioDigest) {
    throw new Error('canonical focused grant does not match the attempt');
  }
  const original = focusedSnapshot(phaseDir, manifest.contractDigest);
  const planned = focusedCommands(phaseDir, attempt.focusedGrantSha256, record, original);
  return { record, planned, original };
}

export function focusedBindingBlocker(binding, snapshot, { record, planned, original }) {
  const { scenarioId, scenarioDigest, contractDigest } = record.manifest;
  if (binding.scenarioDigests?.[scenarioId] !== scenarioDigest) return 'amended-scenario';
  if (binding.contractDigest === contractDigest) return null;
  if ((binding.amendedScenarios ?? []).includes(scenarioId)) return 'amended-scenario';
  // The scenario digest excludes packet commands and sharing with other scenarios.
  const effectiveCommands = source => {
    const scenario = source.scenarioMatrix.find(item => item.id === scenarioId);
    const controlRef = scenario?.negativeControl?.commandRef;
    const linked = command => (command.scenarioIds ?? []).includes(scenarioId);
    const commands = source.boundaryPacket.commands.filter(command => command.id === controlRef
      || (command.kind === 'scenario' && linked(command))
      || (['build', 'run'].includes(command.kind) && (!(command.scenarioIds ?? []).length || linked(command))));
    const controlScenarios = source.scenarioMatrix.filter(item => item.negativeControl?.commandRef === controlRef)
      .map(item => item.id).sort();
    return { commands, controlScenarios };
  };
  const current = effectiveCommands(snapshot);
  const before = effectiveCommands(original);
  if (planned.some(step => !current.commands.some(command => command.id === step.id))
    || stableJson(current) !== stableJson(before)) return 'amended-scenario-commands';
  return null;
}

export function focusedReceiptFor(status, record, command, phase) {
  const receipt = receiptFor(status, command.scope, phase);
  if (!receipt || receipt.gateId !== record.starts?.[command.position]) return null;
  const expected = gateId({ projectId: status.projectId, runId: status.runId, scope: command.scope,
    sourceRevision: receipt.sourceRevision, argv: command.argv });
  return receipt.gateId === expected ? receipt : null;
}

/** Recheck the exact prepared source and executables before accepting the observation. */
export function focusedInputBlocker({ manifest }) {
  const root = manifest.preparedRoot;
  const files = new Map();
  try {
    if (!path.isAbsolute(root) || fs.realpathSync(root) !== root || !fs.statSync(root).isDirectory()) {
      return 'stale-source(focused prepared root is unavailable)';
    }
    const inputs = Object.entries(manifest.inputDigests ?? {});
    if (!inputs.length) return 'stale-source(focused input digests are unavailable)';
    for (const [relative, digest] of inputs) {
      if (!isRelativeFile(relative)) {
        return 'stale-source(focused input path is outside its prepared root)';
      }
      files.set(path.join(root, relative), digest);
    }
    for (const step of manifest.steps) {
      const file = step.executablePath;
      if (!path.isAbsolute(file) || (files.has(file) && files.get(file) !== step.executableSha256)) {
        return 'stale-source(focused executable identity is inconsistent)';
      }
      files.set(file, step.executableSha256);
    }
    for (const [file, digest] of files) {
      if (!isDigest(digest) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile() || hashFile(file) !== digest) {
        return `stale-source(${file})`;
      }
    }
  } catch (error) {
    return `stale-source(${error.path ?? 'focused prepared inputs are unavailable'})`;
  }
  return null;
}

// Native focused gates keep a real nonzero child exit as FAILED. Only the final
// control can use that receipt to prove its separate, signed scenario predicate.
export function focusedStepSatisfied(receipt, captured, step, planned, scenario, dir) {
  if (!receipt || captured?.gateId !== receipt.gateId || receipt.outcome !== captured.outcome
      || receipt.exitCode !== captured.exitCode) return false;
  if (receipt.outcome === 'passed' && receipt.exitCode === 0) return true;
  if (step.position !== planned.length - 1 || step.kind !== 'negativeControl' || !scenario?.oracleFiles
      || step.id !== scenario.negativeControl?.commandRef || receipt.outcome !== 'failed'
      || !Number.isInteger(receipt.exitCode) || receipt.exitCode <= 0
      || receipt.summary !== 'command exited with ' + receipt.exitCode) return false;
  const name = 'stdout-' + step.id + '.txt';
  if (captured.stdout?.path !== name) return false;
  try {
    const bytes = fs.readFileSync(path.join(dir, name));
    return sha256(bytes) === captured.stdout.sha256 && compareControl(scenario, bytes, receipt.exitCode).matches;
  } catch { return false; }
}

export function focusedPassBlocker(status, attempt, { record, planned, original }, dir) {
  if (!Array.isArray(attempt.commands)) return 'receipt-mismatch(attempt command facts unavailable)';
  const scenario = original.scenarioMatrix.find(candidate => candidate.id === attempt.scenarioId);
  for (const command of planned) {
    const receipt = focusedReceiptFor(status, record, command, attempt.phase);
    const captured = attempt.commands.find(facts => facts.commandId === command.id && facts.scope === command.scope);
    if (!receipt || captured?.gateId !== receipt.gateId) return `receipt-mismatch(${command.id})`;
    if (!focusedStepSatisfied(receipt, captured, command, planned, scenario, dir)) return `gate-not-passed(${command.id})`;
  }
  return focusedInputBlocker(record);
}

export function focusedRecoveryBlocker(status, attempt, dir, { record, planned }) {
  const active = activeGatesFor(status, planned.map(command => command.scope));
  if (active.length) return `unsettled(${active[0].id})`;
  if (!Object.keys(record.starts ?? {}).length) return 'focused-pre-start-absence(no canonical start recorded)';
  for (const command of planned) {
    const receipt = focusedReceiptFor(status, record, command, attempt.phase);
    if (!receipt) return `focused-incomplete-dispatch(${command.id} has no exact terminal receipt)`;
    if (receipt.outcome === 'blocked') return `gate-blocked(${receipt.summary})`;
    const captured = Array.isArray(attempt.commands)
      && attempt.commands.find(facts => facts.commandId === command.id && facts.scope === command.scope);
    if (!captured || captured.gateId !== receipt.gateId || captured.outcome !== receipt.outcome || captured.exitCode !== receipt.exitCode
      || captured.kind !== command.kind || captured.cwd !== command.cwd || stableJson(captured.argv) !== stableJson(command.argv)
      || captured.stdout?.path !== `stdout-${command.id}.txt` || captured.stderr?.path !== `stderr-${command.id}.txt`
      || ![captured.stdout, captured.stderr].every(file => isDigest(file.sha256) && hashFile(path.join(dir, file.path)) === file.sha256)) {
      return `focused-missing-evidence(${command.id} captured facts or raw outputs are absent or changed)`;
    }
  }
  return null;
}

/** Match the signed amendment to the native repair decision or a legacy failed gate. */
export function frozenRepairApproval({ status, binding, phase, phaseDir, scenarioId, authorizer, ledger, readiness }) {
  const bad = reason => ({ reason });
  if (!isSafeId(scenarioId)) return bad('frozen B5 requires one exact --item');
  const authority = binding.authority;
  let manifest;
  try {
    manifest = JSON.parse(authority?.manifestRaw);
  } catch {
    return bad('frozen B5 requires a current operator-signed amend-contract binding');
  }
  const reason = /^Validation repair ([A-Za-z0-9][A-Za-z0-9._-]*) after gate ([0-9a-f]{64})(?:[\s:]|$)/.exec(manifest?.reason ?? '');
  const failedGateId = reason?.[2];
  const changes = manifest?.scenarioChanges;
  if (manifest?.action !== 'amend-contract' || manifest.approver !== authorizer || authority.approver !== authorizer
    || sha256(authority.manifestRaw) !== authority.manifestSha256
    || manifest.projectId !== status.projectId || manifest.runId !== status.runId || manifest.phaseId !== phase
    || status.activePath?.phaseId !== phase || binding.planRevision !== status.planRevision
    || manifest.newContractDigest !== binding.contractDigest || manifest.contractPath !== binding.contractPath
    || !isDigest(manifest.previousContractDigest) || manifest.previousContractDigest === binding.contractDigest
    || !Object.hasOwn(binding.scenarioDigests ?? {}, scenarioId) || reason?.[1] !== scenarioId
    || changes?.added?.length !== 0 || changes.removed?.length !== 0
    || (changes.modified ?? []).some(id => id !== scenarioId)) {
    return bad('the current signed amendment must name the authorizer and exact failed item and gate');
  }
  if (binding.scenarioAdmission != null) {
    const blocker = readiness?.blockers?.find(entry => entry.scenarioId === scenarioId);
    if (readiness?.mode !== 'scenario-admission' || readiness.phaseId !== phase
      || readiness.contractDigest !== binding.contractDigest || readiness.revision !== status.revision
      || blocker?.nextAction !== 'repair' || blocker.repairFailureReceipt !== failedGateId || readiness.gateReasons?.length) {
      return bad('native readiness must confirm the scoped repair under this exact binding and revision');
    }
    // The native writer checked the amendment against its authenticated failure.
    // A semantic failure can have a zero process exit, including on a focused first run.
    return { approval: { authoritySha256: authority.manifestSha256, failedGateId } };
  }
  const attempt = (ledger.attempts[scenarioId] ?? []).filter(entry => !entry.name.startsWith('focused-')).at(-1)?.attempt;
  if (attempt?.state !== 'dispatched' || attempt.phase !== phase || attempt.scenarioId !== scenarioId
    || attempt.projectId !== status.projectId || attempt.runId !== status.runId
    || attempt.contractDigest !== manifest.previousContractDigest || !isDigest(attempt.attemptId)) {
    return bad('frozen B5 needs a completed dispatch record for this item under the prior binding');
  }
  const facts = Array.isArray(attempt.commands) && attempt.commands.find(command => command.gateId === failedGateId);
  const receipt = facts && receiptFor(status, facts.scope, phase);
  if (!facts || !isSafeId(facts.commandId) || facts.scope !== scenarioScope(scenarioId, facts.commandId)
    || !receipt || receipt.gateId !== failedGateId || receipt.outcome !== 'failed' || facts.outcome !== 'failed'
    || !Number.isInteger(receipt.exitCode) || receipt.exitCode === 0 || facts.exitCode !== receipt.exitCode
    || !Array.isArray(facts.argv) || gateId({ projectId: status.projectId, runId: status.runId, scope: facts.scope,
      sourceRevision: receipt.sourceRevision, argv: facts.argv }) !== failedGateId) {
    return bad('the signed failure does not match a canonical failed gate for the same item and recorded attempt');
  }
  let selected;
  try {
    selected = selectCommands(focusedSnapshot(phaseDir, manifest.previousContractDigest), scenarioId);
  } catch (error) {
    return bad(`cannot read the prior adopted packet: ${error.message}`);
  }
  const command = [...selected.prerequisites, ...selected.scenario, selected.control].find(candidate => candidate?.id === facts.commandId);
  if (!command || command.kind !== facts.kind || command.cwd !== facts.cwd || stableJson(command.argv) !== stableJson(facts.argv)) {
    return bad('the failed gate does not match the prior adopted command for this item');
  }
  return { approval: { authoritySha256: authority.manifestSha256, failedGateId, failedAttemptId: attempt.attemptId } };
}
