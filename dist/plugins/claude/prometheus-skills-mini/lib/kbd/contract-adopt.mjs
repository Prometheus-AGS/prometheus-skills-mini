// Adoption writer for the mini KBD completion contract (mini #60). Port of
// prometheus-skill-pack ebc8f687 shared/scripts/kbd-contract-adopt.sh.
//
// Canonical writer only: state mutations go through `prometheus kbd decision record`
// (spawned, no shell) — never hand-written journals, waypoints, or signatures. For scratch
// fixtures and tests, `statusFile`/`decisionSink` are the disclosed isolation seams (the
// source's --status-file / KBD_READINESS_STATUS_FILE equivalents).
//
// Adoption lint (VLBV 1.15.0): after structural validation the writer runs
// lib/kbd/contract-lint.mjs (document checks only); `lintOnly` stops there with no canonical
// read or write, and a CRITICAL review finding on acceptance content refuses adoption unless
// `ownerDecision` names a recorded canonical decision.
//
// Exit statuses: 0 adopted/already-adopted (or lint clean); 1 usage/io; 2 invalid contract or lint defect;
// 3 identity mismatch; 4 amendment without --supersedes or verified signed authority (or
// ambiguous lineage); 5 canonical writer failure.

import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { spawnExecutable } from '../platform/spawn.mjs';
import { atomicWrite } from '../platform/atomic-write.mjs';
import {
  contractDigest,
  contractSnapshotBytes,
  latestAdoption,
  legacyContractDigest,
  repoRelative,
  scenarioDigests,
  sha256Of,
  validateAdoptedContract,
} from './adopted-contract.mjs';
import { readDisposition, runPhaseCommand } from './phase-disposition.mjs';
import { lintContract, readReviewFindings } from './contract-lint.mjs';
import { assertOracleFiles, checkInitialOraclePosition } from './oracle-contract.mjs';
import { projectOracleBinding } from './oracle-freeze.mjs';
import { phaseDirectory } from './reconcile-artifacts.mjs';

import { findKbdRoot } from './project-root.mjs';
export { findKbdRoot };

/**
 * Canonical status for `root`: fixture file when given, else the prometheus CLI.
 * Returns { status: 0, json } or { status: 2, stderr } (BLOCKED-class: unavailable writer).
 */
export function readCanonicalStatus({ root, statusFile, spawn = spawnExecutable } = {}) {
  if (statusFile) {
    try {
      return { status: 0, json: JSON.parse(readFileSync(statusFile, 'utf8')) };
    } catch (error) {
      return { status: 2, stderr: `canonical status fixture unreadable: ${error.message}` };
    }
  }
  const result = spawn('prometheus', ['kbd', '--path', root, 'status', '--json']);
  if (result?.status !== 0 || result?.error) {
    return {
      status: 2,
      stderr: 'canonical status unavailable (prometheus kbd status failed — is the canonical writer installed?)',
    };
  }
  try {
    return { status: 0, json: JSON.parse(result.stdout) };
  } catch {
    return { status: 2, stderr: 'canonical status unreadable (prometheus kbd status --json returned non-JSON)' };
  }
}

/** Append a decision through the canonical writer, or to the disclosed sink fixture. */
export function recordDecision({ root, id, commandId, summary, supersedes, decisionSink, spawn = spawnExecutable }) {
  if (decisionSink) {
    // Disclosed fixture seam (scratch isolation): plain append, never canonical state.
    appendFileSync(decisionSink, `${summary}\n`, 'utf8');
    return { status: 0 };
  }
  const args = ['kbd', '--path', root, 'decision', 'record', '--command-id', commandId, '--id', id, '--summary', summary];
  if (supersedes) args.push('--supersedes', supersedes);
  const result = spawn('prometheus', args);
  if (result?.status !== 0 || result?.error) {
    return { status: 1, stderr: `canonical decision record failed: ${result?.stderr ?? result?.error?.message ?? 'unknown'}` };
  }
  return { status: 0 };
}

/**
 * Adopt `contractPath` as the phase's completion contract. Pure orchestration over the
 * helpers above; never throws — returns { status, stdout, stderr }.
 *
 * Mini #66 / full #192: adoption binds the phase in canonical state
 * (`prometheus kbd phase bind-contract`) and writes the byte-exact snapshot
 * `phases/<id>/adopted/<digest>.json`. Once bound, a changed digest is a material amendment
 * that needs `supersedes` plus a signed amend-contract manifest (`amendment` + `signature`),
 * which the runtime verifies. `owner`/`adoptionSource` stay descriptive text, never authority.
 * Exit 4 also covers refused authority; exit 5 is a canonical writer failure.
 */
export function adoptContract(contractPath, ctx = {}) {
  const fail = (stderr, status = 1) => ({ status, stdout: '', stderr: `kbd-contract-adopt: ${stderr}\n` });
  const cwd = ctx.cwd ?? process.cwd();

  if (!existsSync(contractPath)) return fail(`contract not found: ${contractPath}`);
  const root = findKbdRoot(cwd) ?? (ctx.root ?? null);
  if (!root && !ctx.lintOnly) return fail(`no .kbd-orchestrator found above ${cwd}`);
  const absolute = path.isAbsolute(contractPath) ? contractPath : path.join(cwd, contractPath);

  let contract;
  try {
    contract = JSON.parse(readFileSync(absolute, 'utf8'));
  } catch {
    return fail(`contract is not valid JSON: ${absolute}`, 2);
  }

  const errors = validateAdoptedContract(contract);
  if (errors.length > 0) {
    return fail(`contract fails structural validation:\n${errors.join('\n')}`, 2);
  }

  // --- adoption lint (VLBV CR-19/CR-30): document checks only, before any canonical write.
  // Lint with canonical phase owners when available; disclose partial offline checks.
  const statusResult = ctx.canonicalStatus ?? ((root || ctx.statusFile)
    ? readCanonicalStatus({ root: root ?? cwd, statusFile: ctx.statusFile, spawn: ctx.spawn }) : null);
  const lintPhase = contract.identity?.phaseId;
  const reviewPath = root && lintPhase
    ? path.join(root, '.kbd-orchestrator', 'phases', lintPhase, 'review', 'contract', 'findings.json')
    : null;
  const lint = lintContract(contract, {
    status: statusResult?.status === 0 ? statusResult.json : null,
    requireOwners: true,
    reviewPath,
    ...readReviewFindings(reviewPath),
    ownerDecision: ctx.ownerDecision ?? null,
  });
  if (lint.defects.length > 0) return fail(`contract fails adoption lint:\n${lint.defects.join('\n')}`, 2);
  if (ctx.lintOnly && statusResult?.status !== 0) {
    if (ctx.requireCanonical) return fail('canonical status required before signing', 2);
    return { status: 0, stdout: `${lint.summary}\n`, stderr: 'Owner-task checks skipped: canonical status unavailable.\n' };
  }

  const phaseId = contract.identity.phaseId;
  if (statusResult.status !== 0) return fail(statusResult.stderr, 1);
  const statusJson = statusResult.json;

  const canonicalProject = statusJson?.projectId ?? '';
  const canonicalRun = statusJson?.runId ?? '';
  const canonicalPlanRevision = statusJson?.planRevision ?? null;
  if (contract.identity.projectId !== canonicalProject) {
    return fail(`identity.projectId mismatch: contract=${contract.identity.projectId} canonical=${canonicalProject}`, 3);
  }
  if (contract.identity.runId !== canonicalRun) {
    return fail(
      `identity.runId mismatch: contract=${contract.identity.runId} canonical=${canonicalRun} (stale run — amend the contract for the active run)`,
      3,
    );
  }

  if (ctx.lintOnly && !ctx.requireCanonical) return { status: 0, stdout: `${lint.summary}\n`, stderr: '' };
  const rel = repoRelative(root, absolute);
  if (rel === absolute && !absolute.startsWith(root)) return fail(`contract must live inside the repo (${root})`);

  const expectedDir = path.join(root, '.kbd-orchestrator', 'phases', phaseId);
  if (path.dirname(absolute) !== expectedDir) {
    return fail(`identity.phaseId=${phaseId} but contract is not at ${expectedDir}`, 3);
  }

  if (ctx.lintOnly) return { status: 0, stdout: `${lint.summary}\n`, stderr: '' };
  const digest = contractDigest(contract);
  const legacyDigest = legacyContractDigest(contract);
  const decisionId = `contract-adoption-${phaseId}-${digest.slice(0, 8)}`;
  const disposition = readDisposition({ root, phase: phaseId, dispositionFile: ctx.dispositionFile, spawn: ctx.spawn });
  if (disposition.status !== 0) return fail(disposition.stderr, 1);
  const binding = disposition.json.binding ?? null;
  const scenarioMode = Object.hasOwn(contract, 'scenarioAdmission');
  const frozen = contract.scenarioMatrix.filter(s => Object.hasOwn(s, 'oracleFiles'));
  if (frozen.length) {
    try {
      if (!binding) checkInitialOraclePosition(contract, statusJson);
      for (const scenario of frozen) {
        assertOracleFiles(root, scenario);
      }
    } catch (error) { return fail(error.message, 2); }
  }
  if (scenarioMode) {
    if (ctx.decisionSink || ctx.dispositionFile || ctx.statusFile) {
      return fail('scenario-admission: adoption requires the live native writer and canonical readback', 5);
    }
    // An older writer accepts bind-contract but silently drops the new policy. Probe its
    // read-only native readiness before creating a snapshot or recording a binding.
    const probe = runPhaseCommand({ root, args: ['readiness', '--id', phaseId, '--json'], spawn: ctx.spawn });
    let view;
    if (probe.status === 0) {
      try { view = JSON.parse(probe.stdout); } catch { /* handled as an incompatible response below */ }
    }
    if (!view || view.phaseId !== phaseId || !Number.isSafeInteger(view.revision)
        || !['legacy', 'scenario-admission'].includes(view.mode)) {
      return fail(`scenario-admission: native readiness unavailable; use Mini's Full v1.22.0-compatible prometheus binary. ${probe.stderr.trim()}`, 5);
    }
    if (binding && (view.mode !== 'scenario-admission' || view.contractDigest !== binding.contractDigest
        || binding.scenarioAdmission?.version !== 1)) {
      return fail('scenario-admission: existing binding does not match native readiness; use a fresh opted-in phase or reread the binding', 5);
    }
  }
  // The snapshot is content-addressed and immutable. Runtimes up to full pack 1.17 read it beside the
  // contract; 1.18 and later read it from the phase's canonical projection directory, which differs
  // for a nested phase (phases/<parent>/children/<slug>). Both locations hold the same bytes. The
  // projection is resolved from the real project root, which is what its containment check compares.
  const snapshots = [path.join(expectedDir, 'adopted', `${digest}.json`)];
  if (statusJson?.phases?.[phaseId]) {
    const projected = path.join(phaseDirectory(realpathSync.native(root), phaseId, statusJson), 'adopted', `${digest}.json`);
    if (!snapshots.includes(projected)) snapshots.push(projected);
  }
  const snapshotMissing = () => snapshots.some((file) => !existsSync(file));
  const writeSnapshot = () => {
    const bytes = contractSnapshotBytes(contract);
    if (sha256Of(bytes) !== digest) throw new Error('internal error: snapshot digest mismatch');
    for (const file of snapshots) {
      if (existsSync(file)) continue;
      mkdirSync(path.dirname(file), { recursive: true });
      atomicWrite(file, bytes);
    }
  };

  if (binding?.contractDigest === digest) {
    if (snapshotMissing()) writeSnapshot();
    if (!ctx.statusFile && !ctx.dispositionFile && !ctx.decisionSink) projectOracleBinding(snapshots, contract, digest);
    return {
      status: 0,
      stdout: `ALREADY-ADOPTED path=${rel} sha256=${digest} decision=${binding.adoptionDecisionId} bound=revision-${binding.bindingRevision} (idempotent no-op)\n`,
      stderr: '',
    };
  }
  const supersedes = ctx.supersedes ?? null;
  if (binding && (!supersedes || !ctx.amendment || !ctx.signature)) {
    return fail(
      `bound contract changed (digest ${binding.contractDigest} -> ${digest}).\n` +
        'A material amendment requires --supersedes <decision> --amendment <manifest> --signature <sig>.\n' +
        `Generate the manifest with: node scripts/kbd-scope-authority-template.mjs amend-contract --phase ${phaseId} --contract ${rel}`,
      4,
    );
  }

  const latest = latestAdoption(statusJson, rel);
  if (latest === 'ambiguous') {
    return fail(
      `multiple non-superseded adoption decisions for ${rel} — canonical state needs operator adjudication (prometheus kbd conflicts)`,
      4,
    );
  }
  let legacyMatch = false;
  if (latest) {
    if (latest.digest === digest || latest.digest === legacyDigest) {
      legacyMatch = true;
    } else if (!binding) {
      return fail(
        `contract differs from its unbound text adoption (${latest.digest} -> ${digest}).\n` +
          'Restore the adopted content and re-run to bind it, then amend with a signed manifest.',
        4,
      );
    } else if (!supersedes) {
      return fail(
        `contract changed (digest ${latest.digest} -> ${digest}) but no --supersedes given.\n` +
          `Amendments require explicit operator version-adoption: re-run with --supersedes ${latest.id}`,
        4,
      );
    } else if (supersedes !== latest.id) {
      return fail(`--supersedes ${supersedes} does not match latest adoption decision ${latest.id}`, 4);
    }
  }

  // Canonical binding first (authoritative), then the compatibility decision, then the
  // digest-neutral stamp of the working file — never the file before canonical success.
  writeSnapshot();
  const bindArgs = ['bind-contract', '--id', phaseId, '--contract-path', rel, '--contract-digest', digest,
    '--plan-revision', String(canonicalPlanRevision ?? 0), '--adoption-decision', decisionId,
    ...Object.entries(scenarioDigests(contract)).flatMap(([id, d]) => ['--scenario-digest', `${id}=${d}`])];
  if (binding) bindArgs.push('--amendment', ctx.amendment, '--signature', ctx.signature);
  // The disclosed decision-sink seam records the bind it would perform; it never writes
  // canonical state (fixture isolation only).
  const bound = ctx.decisionSink
    ? (appendFileSync(ctx.decisionSink, `PHASE-BIND ${bindArgs.join(' ')}\n`, 'utf8'), { status: 0, stdout: '', stderr: '' })
    : runPhaseCommand({ root, args: bindArgs, spawn: ctx.spawn });
  if (bound.status !== 0) {
    return fail(`canonical binding refused (exit ${bound.status}): ${bound.stdout}${bound.stderr}`.trim(), bound.status === 7 ? 4 : 5);
  }
  if (scenarioMode) {
    const confirmed = readDisposition({ root, phase: phaseId, spawn: ctx.spawn });
    const persisted = confirmed.json?.binding;
    if (persisted?.contractDigest !== digest || persisted.scenarioAdmission?.version !== 1) {
      return fail('scenario-admission: native binding readback did not confirm the adopted digest and policy; inspect the phase before retrying', 5);
    }
  }
  if (!ctx.statusFile && !ctx.dispositionFile && !ctx.decisionSink) projectOracleBinding(snapshots, contract, digest);
  if (legacyMatch) {
    return {
      status: 0,
      stdout: `ALREADY-ADOPTED path=${rel} sha256=${digest} decision=${latest.id} bound=revision-1 (text adoption upgraded to canonical binding)\n`,
      stderr: '',
    };
  }

  const commandId = ctx.commandId ?? `contract-adopt-${phaseId}-${digest.slice(0, 8)}`;
  const summary =
    `ADOPTED-CONTRACT path=${rel} sha256=${digest} planRevision=${canonicalPlanRevision} ` +
    `adoptionSource=${contract.adoptionSource} owner=${contract.decisionOwner} ` +
    `scenarios=${contract.scenarioMatrix.map((s) => s.id).join(',')}`;
  const recorded = recordDecision({
    root,
    id: decisionId,
    commandId,
    summary,
    supersedes,
    decisionSink: ctx.decisionSink,
    spawn: ctx.spawn,
  });
  if (recorded.status !== 0) return fail(`${recorded.stderr} (binding is authoritative and was recorded)`, 5);

  // Stamp identity.planRevision + identity.contractDigest. Stamping is digest-neutral by
  // construction (both fields are excluded from the digest payload); assert it anyway.
  const stamped = {
    ...contract,
    identity: { ...contract.identity, planRevision: canonicalPlanRevision, contractDigest: digest },
  };
  if (contractDigest(stamped) !== digest) return fail('internal error: stamping changed the digest', 1);
  atomicWrite(absolute, `${JSON.stringify(stamped, null, 2)}\n`);

  const after = readDisposition({ root, phase: phaseId, dispositionFile: ctx.dispositionFile, spawn: ctx.spawn });
  const revision = after.status === 0 ? after.json.binding?.bindingRevision ?? '?' : '?';
  return {
    status: 0,
    stdout: `ADOPTED path=${rel} sha256=${digest} planRevision=${canonicalPlanRevision} decision=${decisionId} bound=revision-${revision}${supersedes ? ` supersedes=${supersedes}` : ''}\n`,
    stderr: '',
  };
}
