// Owner decisions resolve exactly one recorded session stop. The separate B5
// writer admits repair authority; a goal resolution cannot serve as its manifest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnExecutable } from '../../platform/spawn.mjs';
import { hashFile, isDigest, sha256, stableJson } from '../item-contract.mjs';

const namespace = 'prometheus-kbd-scope-amendment'; // existing operator trust policy

export function prepareOwnerDecision({ context, previous, disposition, approver }) {
  const decision = previous?.decision;
  if (!['resume', 'close-unmet'].includes(disposition)) throw new Error('Owner disposition must be resume or close-unmet.');
  if (!context || decision?.result !== 'STOP' || context.phase !== decision.phase ||
      context.status.projectId !== decision.projectId || context.status.runId !== decision.runId ||
      context.binding.contractDigest !== decision.contractDigest || !isDigest(decision.contractDigest)) {
    throw new Error('Owner resolution requires a recorded STOP for this project, run, phase and binding.');
  }
  // Prefer the principal that the native writer verified when admitting the
  // binding. A legacy contract may instead name its enrolled principal directly.
  const principal = context.binding.authority?.approver ?? context.snapshot.decisionOwner;
  if (!approver || approver !== principal) throw new Error('Use the enrolled decision owner of this binding.');
  const stopDigest = sha256(stableJson(decision));
  const receipt = path.join(context.phaseDir, 'evidence', 'goal-decisions', stopDigest + '.json');
  if (hashFile(receipt) !== stopDigest) throw new Error('The named STOP has no matching retained terminal receipt.');
  return stableJson({ schemaVersion: 1, kind: 'kbd.goal-owner-decision', namespace,
    projectId: decision.projectId, runId: decision.runId, phase: decision.phase, contractDigest: decision.contractDigest,
    stopDigest, reason: decision.reason, decisionNeeded: decision.nextAction, disposition, approver,
    previousResolution: previous.ownerResolution?.manifestSha256 ?? null });
}

function signerPolicy(context) {
  const trustedPolicyDigest = context.binding.authority?.allowedSignersSha256;
  // A custom XDG location is useful when the native authority already pins its
  // exact bytes. An unbound policy path cannot be supplied by the invoking session.
  const directory = isDigest(trustedPolicyDigest) && process.env.XDG_CONFIG_HOME
    ? process.env.XDG_CONFIG_HOME : path.join(os.userInfo().homedir, '.config');
  const policy = fs.realpathSync(path.join(directory, 'prometheus', 'kbd-scope-allowed-signers'));
  const root = fs.realpathSync(context.root);
  if (policy === root || policy.startsWith(root + path.sep)) throw new Error('The signer policy must be outside the consumer workspace.');
  const bytes = fs.readFileSync(policy);
  if (trustedPolicyDigest && sha256(bytes) !== trustedPolicyDigest) throw new Error('Signer policy differs from the native binding.');
  return bytes;
}

export function verifyOwnerDecision({ context, previous, disposition, approver, signatureFile }) {
  const manifestRaw = prepareOwnerDecision({ context, previous, disposition, approver });
  if (!signatureFile) throw new Error('Provide the detached operator signature.');
  const signature = fs.readFileSync(path.resolve(signatureFile), 'utf8');
  return verifySignedManifest(context, manifestRaw, approver, disposition, signature);
}

// Reconstruct from the exact retained STOP. A mutable view cannot turn an
// earlier resume into close-unmet or make an old approval apply to a new run.
export function verifyRetainedOwnerDecision(context, resolution) {
  const { manifestRaw, signature, approver, disposition, stopDigest, manifestSha256 } = resolution ?? {};
  if (!isDigest(stopDigest) || typeof manifestRaw !== 'string' || manifestSha256 !== sha256(manifestRaw)) {
    throw new Error('Invalid retained owner decision.');
  }
  const receipt = path.join(context.phaseDir, 'evidence', 'goal-decisions', stopDigest + '.json');
  if (hashFile(receipt) !== stopDigest) throw new Error('The original STOP receipt is unavailable.');
  const manifest = JSON.parse(manifestRaw);
  const previous = { decision: JSON.parse(fs.readFileSync(receipt, 'utf8')),
    ownerResolution: { manifestSha256: manifest.previousResolution } };
  const expected = prepareOwnerDecision({ context, previous, approver, disposition });
  if (expected !== manifestRaw) throw new Error('The retained owner decision disagrees with its signed STOP.');
  const verified = verifySignedManifest(context, expected, approver, disposition, signature);
  if (verified.allowedSignersSha256 !== resolution.allowedSignersSha256) throw new Error('The signing policy changed.');
  return verified;
}

function verifySignedManifest(context, manifestRaw, approver, disposition, signature) {
  const policy = signerPolicy(context);
  if (!signature.startsWith('-----BEGIN SSH SIGNATURE-----')) throw new Error('Expected a detached OpenSSH signature.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbd-goal-approval-'));
  try {
    // Copy and verify the exact bytes retained for audit. User-controlled
    // filenames are never passed to a shell or interpolated in a command.
    const allowed = path.join(dir, 'signers');
    const sig = path.join(dir, 'signature');
    fs.writeFileSync(allowed, policy, { mode: 0o600 });
    fs.writeFileSync(sig, signature, { mode: 0o600 });
    const verification = spawnExecutable('ssh-keygen', ['-Y', 'verify', '-f', allowed, '-I', approver, '-n', namespace, '-s', sig],
      { input: manifestRaw });
    if (verification.error || verification.status !== 0) throw new Error('Owner signature verification failed. The recorded stop stands.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { disposition, approver, stopDigest: JSON.parse(manifestRaw).stopDigest, manifestSha256: sha256(manifestRaw),
    signature, allowedSignersSha256: sha256(policy), manifestRaw };
}
