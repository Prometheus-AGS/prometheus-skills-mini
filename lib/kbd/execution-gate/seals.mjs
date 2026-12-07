// These decisions attest bytes observed by the pack runner. A native gate
// receipt independently attests dispatch identity and process outcome.
import path from 'node:path';
import { hashFile, isDigest, isSafeId, sha256, stableJson } from '../item-contract.mjs';

const short = value => sha256(stableJson(value)).slice(0, 32);
const scope = (status, phase, item) => short([status.projectId, status.runId, phase, item]);
const prefix = (kind, status, phase, item) => kind + '-' + scope(status, phase, item) + '-';
const rows = (status, prefix) => Object.values(status.decisions ?? {}).filter(row => row.id?.startsWith(prefix));

function seal(kind, prefix, identity, value) {
  return { id: prefix + short(identity), claim: kind + ' ' + sha256(stableJson(value)) };
}
function matches(status, expected) {
  const decisions = Object.values(status.decisions ?? {});
  return decisions.some(row => row.id === expected.id && row.summary === expected.claim) &&
    !decisions.some(row => row.supersedes === expected.id);
}

function capturePrefix(status, phase, item, attemptId) {
  return prefix('capture', status, phase, item) + short(attemptId) + '-';
}
export function captureSeal(status, attempt, command) {
  return seal('KBD-CAPTURE', capturePrefix(status, attempt.phase, attempt.scenarioId, attempt.attemptId), command.commandId,
    [attempt.projectId, attempt.runId, attempt.phase, attempt.contractDigest, attempt.scenarioDigest,
      attempt.scenarioId, attempt.attemptId, attempt.sequence, attempt.createdAt, attempt.candidate ?? null,
      attempt.authorization?.sha256, attempt.boundary, attempt.planned, command]);
}
export function captureBlocker(status, phase, item, attempt, dir, required = false) {
  const keys = rows(status, capturePrefix(status, phase, item, attempt.attemptId));
  if (!keys.length && !required) return null;
  const commands = attempt.commands ?? [];
  if (!commands.length || keys.length !== commands.length || new Set(commands.map(cmd => cmd.commandId)).size !== commands.length) {
    return 'capture count differs from canonical dispatch';
  }
  for (const cmd of commands) {
    if (!matches(status, captureSeal(status, attempt, cmd)) || !isSafeId(cmd.commandId)) return 'dispatch capture seal mismatch';
    for (const stream of ['stdout', 'stderr']) {
      const name = stream + '-' + cmd.commandId + '.txt';
      if (cmd[stream]?.path !== name || !isDigest(cmd[stream].sha256) || hashFile(path.join(dir, name)) !== cmd[stream].sha256) {
        return 'captured ' + stream + ' differs from dispatch';
      }
    }
  }
  return null;
}

export function verdictSeal(status, phase, item, contractDigest, attemptId, observation) {
  const { recordedAt, ...facts } = observation;
  return seal('KBD-ITEM-VERDICT', prefix('verdict', status, phase, item), attemptId, [contractDigest, facts]);
}

export function packetSeal(status, phase, contractDigest, row) {
  return seal('KBD-PACKET-VERDICT', prefix('packet', status, phase, row.id), row.attemptId, [contractDigest, row]);
}
export function hasItemSeals(status, phase, item) {
  return ['capture', 'verdict', 'packet'].some(kind => rows(status, prefix(kind, status, phase, item)).length);
}
export function packetBlocker(status, phase, item, digest, entries) {
  const expected = rows(status, prefix('packet', status, phase, item));
  if (!expected.length) return null;
  return expected.length === entries.length && entries.every(row => matches(status, packetSeal(status, phase, digest, row)))
    ? null : 'canonical packet verdict mismatch';
}
export function ledgerBlocker(status, phase, item, entries) {
  // Missing a later sealed run must not expose an earlier favorable verdict.
  const captures = rows(status, prefix('capture', status, phase, item));
  const verdicts = rows(status, prefix('verdict', status, phase, item));
  const seenCaptures = new Set();
  const seenVerdicts = new Set();
  let lastSealedSequence = 0;
  for (const { attempt, observation, dir } of entries) {
    if (!attempt) continue;
    const keys = rows(status, capturePrefix(status, phase, item, attempt.attemptId));
    if (keys.length) {
      if (!Number.isSafeInteger(attempt.sequence) || attempt.sequence <= lastSealedSequence) return 'canonical dispatch order mismatch';
      lastSealedSequence = attempt.sequence;
    }
    for (const row of keys) seenCaptures.add(row.id);
    const err = captureBlocker(status, phase, item, attempt, dir);
    if (err) return err;
    if (!observation) continue;
    const expected = verdictSeal(status, phase, item, attempt.contractDigest, observation.sealIdentity ?? attempt.attemptId, observation);
    if (matches(status, expected)) seenVerdicts.add(expected.id);
    else if (keys.length || observation.sealIdentity || verdicts.some(row => row.id === expected.id)) return 'canonical item verdict mismatch';
    else if (lastSealedSequence || seenVerdicts.size) return 'unsealed observation follows a canonical verdict';
  }
  if (seenCaptures.size !== captures.length || seenVerdicts.size !== verdicts.length) return 'canonical evidence missing from ledger';
  return null;
}
