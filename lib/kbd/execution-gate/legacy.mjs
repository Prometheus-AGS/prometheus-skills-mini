// Compatibility for in-flight pre-gate attempts. This module never dispatches a command.
import fs from 'node:fs';
import path from 'node:path';
import { spawnExecutable } from '../../platform/spawn.mjs';
import { classicEntries, readLedger, spentAuthorizations } from '../worklist.mjs';
import { gateId, hashFile, isDigest, readJson, receiptFor, selectCommands, sha256, stableJson } from '../item-contract.mjs';
import { sharedFailedBuild } from '../legacy-repair.mjs';
import { currentGrantDecision, nativeGrantId } from './authority.mjs';

function nativeGates(root, status, spawn = spawnExecutable) {
  if (status.activeGates && status.latestGateReceipts) return status;
  const out = spawn('prometheus', ['kbd', '--path', root, 'validation', 'inspect']);
  if (out.status !== 0) throw new Error('Cannot check native gate history for this upgrade.');
  const view = JSON.parse(out.stdout);
  if (view.runId !== status.runId || view.projectId !== status.projectId || view.revision !== status.revision ||
      !view.activeGates || !view.latestGateReceipts) throw new Error('Native gate history changed during upgrade.');
  return view;
}
const scopeMatches = (gate, phase, id) => gate.phaseId === phase && gate.scope?.startsWith('scenario:' + id + ':');

export function remainingLegacyItems({ root, phase, phaseDir, status, binding, authorizer, spawn }) {
  const file = path.join(phaseDir, 'adopted', binding.contractDigest + '.json');
  if (!isDigest(binding.contractDigest) || hashFile(file) !== binding.contractDigest) throw new Error('Current bound snapshot required.');
  if (authorizer !== (binding.authority?.approver ?? readJson(file).decisionOwner)) throw new Error('The enrolled owner must authorize the untouched items.');
  const gates = nativeGates(root, status, spawn);
  const receipts = [...Object.values(gates.latestGateReceipts), ...Object.values(gates.activeGates)];
  const classicFile = path.join(phaseDir, 'boundary-results.json');
  const classic = fs.existsSync(classicFile) ? readJson(classicFile) : null;
  const ledger = readLedger(phaseDir);
  const ids = Object.keys(binding.scenarioDigests);
  const remaining = ids.filter(id => !ledger.attempts[id]?.length && !classicEntries(classic, id, ids).length &&
    !receipts.some(gate => scopeMatches(gate, phase, id)) &&
    !sharedFailedBuild({ status, phase, phaseDir, ledger, scenarioId: id, contractDigest: binding.contractDigest }));
  if (!remaining.length) throw new Error('No untouched B4 items remain.');
  return remaining.sort();
}

export function upgradeableRepair({ root, phase, phaseDir, status, spawn, prior, proof, item }) {
  if (prior.decisionId || prior.item !== item || stableJson(prior.validationRepair ?? prior.legacyRepair) !== stableJson(proof)) return false;
  const ledger = readLedger(phaseDir);
  if (spentAuthorizations(ledger).has(sha256(JSON.stringify(prior)))) return false;
  // A later item stub counts even if its attempt.json write was interrupted.
  const authorized = Date.parse(prior.authorizedAt);
  if (!Number.isFinite(authorized) || ledger.attempts[item]?.some(row => !row.attempt ||
    (row.attempt.boundary === 'B5' && Date.parse(row.attempt.createdAt) >= authorized))) return false;
  const gates = nativeGates(root, status, spawn);
  if (Object.values(gates.activeGates).some(gate => scopeMatches(gate, phase, item))) return false;
  const finishes = Object.values(gates.latestGateReceipts).filter(gate => scopeMatches(gate, phase, item));
  // The owner's signature identifies the original failure. A newer canonical
  // finish cannot be hidden by moving the timestamp on the old workspace event.
  const original = ledger.attempts[item]?.find(row => row.attempt?.attemptId === proof.failedAttemptId)?.attempt;
  const originals = new Set([proof.failedGateId, ...(original?.commands ?? []).map(cmd => cmd.gateId)].filter(isDigest));
  const originalRevisions = finishes.filter(gate => originals.has(gate.gateId)).map(gate => gate.sourceRevision).filter(Number.isSafeInteger);
  return finishes.every(gate => originals.has(gate.gateId) || (originalRevisions.length &&
    Number.isSafeInteger(gate.sourceRevision) && gate.sourceRevision < Math.max(...originalRevisions)));
}

// Existing immutable observations keep their normal reader. For an unrecorded
// historical attempt, allow only a terminal negative observation backed by real
// native finishes of the exact commands, scopes and candidate's bound scenario.
export function historicalObservation(context, attempt, item, entry) {
  if (!['FAIL', 'BLOCKED'].includes(entry.status)) throw new Error('Pre-upgrade attempts can retain only FAIL or BLOCKED.');
  const event = attempt.authorization?.event;
  if (event?.decisionId || !event || !isDigest(attempt.attemptId) || !['B4', 'B5'].includes(event.boundary) ||
      event.boundary !== attempt.boundary || event.contractDigest !== attempt.contractDigest ||
      attempt.phase !== context.phase || attempt.scenarioId !== item || context.status.activePath?.phaseId !== context.phase ||
      attempt.contractDigest !== context.binding.contractDigest || attempt.projectId !== context.status.projectId ||
      attempt.runId !== context.status.runId || attempt.scenarioDigest !== context.binding.scenarioDigests[item]) {
    throw new Error('Historic attempt does not match the current phase, run and bound item.');
  }
  const id = nativeGrantId(context.status, context.phase, event);
  if (Object.values(context.status.decisions ?? {}).some(row => row.id === id)) {
    const mirror = readJson(path.join(context.phaseDir, 'boundary-authorization.json')).events.find(row => row.decisionId === id);
    if (!mirror?.eligibleItems || mirror.eligibleItems.includes(item) || !currentGrantDecision(context.status, mirror)) {
      throw new Error('A native grant exists for this item. Its original dispatch reservation is required.');
    }
  }
  const selected = selectCommands(context.snapshot, item);
  const commands = [...selected.prerequisites, ...selected.scenario, selected.control].filter(Boolean);
  const receipts = [];
  if (!attempt.commands?.length) throw new Error('Historic attempt has no native command finish.');
  for (const facts of attempt.commands) {
    const command = commands.find(cmd => cmd.id === facts.commandId && cmd.scope === facts.scope);
    const receipt = command && receiptFor(context.status, command.scope, context.phase);
    if (!receipt || receipt.gateId !== facts.gateId || receipt.outcome !== facts.outcome || receipt.exitCode !== facts.exitCode ||
        receipt.gateId !== gateId({ ...context.status, scope: command.scope, sourceRevision: receipt.sourceRevision, argv: command.argv }) ||
        facts.stdout?.path !== 'stdout-' + command.id + '.txt' || facts.stderr?.path !== 'stderr-' + command.id + '.txt') {
      throw new Error('Historic recording requires the exact native finish for each captured command.');
    }
    receipts.push(receipt.gateId);
  }
  return sha256(stableJson(['historical-observation', item, receipts]));
}
