// Legacy B5 uses the signature already verified by the canonical contract writer.
// Hash the actual failure so a grant for a different observation cannot be replayed.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { classicEntries } from './worklist.mjs';
import { computeCeilings } from './adopted-contract.mjs';
import { hashFile, isDigest, isSafeId, readJson, sha256, stableJson } from './item-contract.mjs';

const unmet = value => ['FAIL', 'BLOCKED'].includes(value);
const validItem = (binding, id) => isSafeId(id) && Object.hasOwn(binding.scenarioDigests ?? {}, id);

// A failed shared build has one physical receipt. Its enrolled dependents may
// each request a grant, but no sibling acquires the selected item's authority.
export function sharedFailedBuild({ phaseDir, status, phase, scenarioId, ledger, contractDigest }) {
  if (!isDigest(contractDigest)) return null;
  const file = path.join(phaseDir, 'adopted', contractDigest + '.json');
  if (hashFile(file) !== contractDigest) return null;
  const snapshot = readJson(file);
  const builds = new Set((snapshot.boundaryPacket?.commands ?? []).filter(c => c.kind === 'build' &&
    (!c.scenarioIds?.length || c.scenarioIds.includes(scenarioId))).map(c => c.id));
  const candidates = [];
  for (const entries of Object.values(ledger.attempts)) {
    const attempt = entries.at(-1)?.attempt;
    if (!attempt || attempt.phase !== phase || attempt.runId !== status.runId || attempt.projectId !== status.projectId
        || attempt.contractDigest !== contractDigest || !isDigest(attempt.attemptId)) continue;
    for (const cmd of attempt.commands ?? []) {
      if (cmd.kind === 'build' && builds.has(cmd.commandId) && ['failed', 'blocked'].includes(cmd.outcome) && isDigest(cmd.gateId)) {
        candidates.push({ attemptId: attempt.attemptId, gateId: cmd.gateId, commandId: cmd.commandId,
          createdAt: attempt.createdAt, contractDigest });
      }
    }
  }
  return candidates.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1) ?? null;
}

export function legacyFailure({ status, phase, phaseDir, binding, scenarioId, ledger, contractDigest }) {
  if (!validItem(binding, scenarioId) || !isDigest(contractDigest) || status.activePath?.phaseId !== phase) {
    return { reason: 'legacy B5 requires an exact bound item in the active phase' };
  }
  const entry = ledger.attempts[scenarioId]?.at(-1);
  if (entry) {
    const attempt = entry.attempt;
    if (!attempt || !isDigest(attempt.attemptId) || attempt.contractDigest !== contractDigest ||
        attempt.phase !== phase || attempt.projectId !== status.projectId || attempt.runId !== status.runId ||
        attempt.scenarioId !== scenarioId) return { reason: 'latest attempt does not match the failed binding' };
    const observation = entry.observation;
    const recordedFailure = observation?.attemptId === attempt.attemptId && unmet(observation.entry?.status);
    const blockedPrerequisite = attempt.commands?.some(c =>
      ['build', 'run'].includes(c.kind) && ['blocked', 'failed'].includes(c.outcome));
    const interrupted = attempt.state === 'dispatching';
    if (!recordedFailure && !blockedPrerequisite && !interrupted) {
      return { reason: 'the latest attempt has no failed or blocked observation or interrupted dispatch' };
    }
    return { failureDigest: sha256(stableJson({ attempt, observation })), attemptId: attempt.attemptId };
  }
  const shared = sharedFailedBuild({ status, phaseDir, phase, scenarioId, ledger, contractDigest });
  if (shared) {
    return { failureDigest: sha256(stableJson({ scenarioId, ...shared })), attemptId: shared.attemptId };
  }
  const file = path.join(phaseDir, 'boundary-results.json');
  if (!existsSync(file)) return { reason: 'no recorded failure for the selected item' };
  const classic = readJson(file);
  if (classic.phase !== phase || classic.runId !== status.runId || (classic.projectId && classic.projectId !== status.projectId)
      || classic.contractDigest !== contractDigest) return { reason: 'packet failure belongs to a different binding' };
  const entries = classicEntries(classic, scenarioId, Object.keys(binding.scenarioDigests));
  if (!entries?.some(row => unmet(row.status))) return { reason: 'no failed or blocked packet verdict for the selected item' };
  return { failureDigest: sha256(stableJson({ contractDigest, phase, runId: status.runId, scenarioId, entries,
    sourceDigests: classic.sourceDigests })) };
}

/** Check the adopted repair ceiling at both issuance and consumption. */
export function repairBudgetBlocker({ phaseDir, ledger, status, phase, binding, snapshot, classic }) {
  if (!snapshot) {
    const file = path.join(phaseDir, 'adopted', binding.contractDigest + '.json');
    if (!isDigest(binding.contractDigest) || hashFile(file) !== binding.contractDigest) {
      return 'budget unavailable for the live contract binding';
    }
    snapshot = readJson(file);
  }
  if (classic === undefined) {
    const file = path.join(phaseDir, 'boundary-results.json');
    classic = existsSync(file) ? readJson(file) : null;
  }
  const sameRun = attempt => attempt?.runId === status.runId && attempt.phase === phase
    && (!attempt.projectId || attempt.projectId === status.projectId);
  const attempts = Object.values(ledger.attempts).flat().filter(entry => sameRun(entry.attempt) && entry.attempt.boundary === 'B5');
  const reported = sameRun(classic) && classic.budgetConsumption?.values?.repairAttempts;
  const used = Math.max(attempts.length, reported?.class !== 'unknown' && Number.isSafeInteger(reported?.value) ? reported.value : 0);
  const ceiling = computeCeilings(snapshot.budgets).repairAttempts;
  return used >= ceiling ? `repair budget exhausted (${used} of ${ceiling} repairAttempts used)` : null;
}

export function legacyRepairApproval(context) {
  const { status, binding, phase, scenarioId, authorizer } = context;
  const authority = binding.authority;
  let manifest;
  try {
    manifest = JSON.parse(authority?.manifestRaw);
  } catch {
    return { reason: 'legacy B5 requires a current operator-signed amend-contract binding' };
  }
  const changes = manifest?.scenarioChanges;
  if (manifest?.kind !== 'kbd.scope-authority' || manifest.namespace !== 'prometheus-kbd-scope-amendment'
      || authority.namespace !== manifest.namespace || !isDigest(authority.allowedSignersSha256)
      || !authority.signature?.includes('-----BEGIN SSH SIGNATURE-----')
      || manifest.action !== 'amend-contract' || manifest.approver !== authorizer || authority.approver !== authorizer
      || sha256(authority.manifestRaw) !== authority.manifestSha256 || manifest.phaseId !== phase
      || manifest.projectId !== status.projectId || manifest.runId !== status.runId || binding.planRevision !== status.planRevision
      || manifest.newContractDigest !== binding.contractDigest || manifest.contractPath !== binding.contractPath
      || !isDigest(manifest.previousContractDigest) || manifest.previousContractDigest === binding.contractDigest
      || changes?.added?.length !== 0 || changes.removed?.length !== 0 || !Array.isArray(changes.modified)
      || changes.modified.some(id => id !== scenarioId)) {
    return { reason: 'the current signed owner amendment must cover only this scenario and binding' };
  }
  const failure = legacyFailure({ ...context, contractDigest: manifest.previousContractDigest });
  if (!failure.failureDigest) return failure;
  if (manifest.reason !== `Legacy B5 repair ${scenarioId} after failure ${failure.failureDigest}`) {
    return { reason: 'the owner signature does not cover the exact recorded failure and item' };
  }
  return { approval: { authoritySha256: authority.manifestSha256, failureDigest: failure.failureDigest,
    ...(failure.attemptId && { failedAttemptId: failure.attemptId }) } };
}
