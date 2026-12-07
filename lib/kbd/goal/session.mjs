import fs from 'node:fs';
import path from 'node:path';
import { acquireLock } from '../../platform/lock.mjs';
import { atomicWrite } from '../../platform/atomic-write.mjs';
import { readJson, sha256, stableJson } from '../item-contract.mjs';
import { within } from '../method-context/paths.mjs';

// Evidence trees are in the consumer project. Check each existing ancestor before writing
// through it so a linked evidence directory cannot redirect the terminal receipt.
function ownedFile(directory, ...parts) {
  const root = fs.realpathSync(directory);
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    const entry = fs.lstatSync(current, { throwIfNoEntry: false });
    if (entry && (entry.isSymbolicLink() || !within(root, fs.realpathSync(current)))) throw new Error('Goal evidence path is outside the phase.');
  }
  return current;
}

// Poll IDs identify completed observations. Replaying a transport request cannot spend a second check.
export function updateWait(previous, { job, observation, check, finished }, limits, now) {
  if (!job) return previous;
  if (previous && previous.id !== job) throw new Error('Finish the outstanding job before recording another job');
  if (finished) {
    if (!previous) throw new Error('Unknown running job');
    return null;
  }
  if (!observation) throw new Error('A running job needs its latest observation');
  if (!previous) {
    if (check) throw new Error('Record the initial job observation before consuming a follow-up check');
    return { id: job, observation, firstSeenAt: now, deadline: now + limits.minutes * 60000, checks: [] };
  }
  if (!check || previous.checks.includes(check)) return previous;
  if (now >= previous.deadline || previous.checks.length >= limits.checks) return previous;
  return { ...previous, observation, checks: [...previous.checks, check] };
}

export function goalSession(phaseDir, record, evaluate) {
  const file = ownedFile(phaseDir, 'goal-session.json');
  const unlock = record ? acquireLock(file + '.lock') : null;
  try {
    const previous = fs.existsSync(file) ? readJson(file) : null;
    const state = evaluate(previous);
    if (record) {
      const bytes = stableJson(state.decision);
      if (state.decision.result !== 'CONTINUE') {
        const receipt = ownedFile(phaseDir, 'evidence', 'goal-decisions', sha256(bytes) + '.json');
        if (!fs.existsSync(receipt)) atomicWrite(receipt, bytes);
      }
      atomicWrite(file, stableJson(state));
    }
    return state.decision;
  } finally {
    unlock?.();
  }
}
