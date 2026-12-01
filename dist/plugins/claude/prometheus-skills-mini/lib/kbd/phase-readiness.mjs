// Deterministic Plan→Execute readiness gate (mini #60). Port of prometheus-skill-pack
// ebc8f687 shared/scripts/kbd-phase-readiness-check.sh.
//
// Read-only against canonical state; never writes success evidence, never fabricates PASS.
// Emits exactly READY or a rejection with the minimal missing/failed list.
//
// Checks (in order; recoverable failures collected):
//   contract   adopted-contract.json exists + passes structural/quality validation
//   identity   contract projectId/runId/phaseId agree with canonical status
//   adoption   latest non-superseded adoption decision for the contract path carries the same
//              digest — mismatch or superseded => REJECT-STALE; absent => BLOCKED (adoption)
//   spec delta a v2 contract's method.specDeltaDigest equals the recomputed digest of the
//              phase's OpenSpec deltas — a changed bound requirement => REJECT-STALE (VLBV CR-04)
//   coverage   every scenarioMatrix ownerTask resolves uniquely in canonical phase change
//              tasks from `prometheus kbd status --json` (full #209)
//
// Statuses: 0 READY; 1 usage/io; 2 BLOCKED (minimal missing list on stdout);
// 3 REJECT-IDENTITY; 4 REJECT-STALE; 5 contract malformed.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  contractDigest,
  latestAdoption,
  legacyContractDigest,
  repoRelative,
  validateAdoptedContract,
} from './adopted-contract.mjs';
import { readScenarioReadiness } from './scenario-readiness.mjs';
import { readDisposition } from './phase-disposition.mjs';
import { findKbdRoot, readCanonicalStatus } from './contract-adopt.mjs';
import { specDeltaDigest } from './spec-delta-digest.mjs';

/**
 * Readiness evaluation. `ctx`: { cwd, phaseDir, contractPath, statusFile, spawn, root }.
 * Never throws — returns { status, stdout, stderr }.
 */
export function phaseReadiness(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd();
  const root = ctx.root ?? findKbdRoot(cwd);

  let phaseDir = ctx.phaseDir;
  let phase = ctx.phase;
  if (!phaseDir) {
    if (!phase) return { status: 1, stdout: '', stderr: 'usage: --phase <id> or --phase-dir <dir>\n' };
    if (!root) return { status: 1, stdout: '', stderr: `no .kbd-orchestrator above ${cwd}\n` };
    phaseDir = path.join(root, '.kbd-orchestrator', 'phases', phase);
  }
  if (!existsSync(phaseDir)) {
    return { status: 2, stdout: `BLOCKED missing=phase-dir(${phaseDir})\n`, stderr: '' };
  }
  if (!phase) phase = path.basename(phaseDir);
  const contractPath = ctx.contractPath ?? path.join(phaseDir, 'adopted-contract.json');
  const absoluteContract = path.isAbsolute(contractPath) ? contractPath : path.join(cwd, contractPath);

  if (!existsSync(absoluteContract)) {
    return { status: 2, stdout: `BLOCKED missing=contract(${absoluteContract})\n`, stderr: '' };
  }
  let contract;
  try {
    contract = JSON.parse(readFileSync(absoluteContract, 'utf8'));
  } catch {
    return { status: 5, stdout: '', stderr: `MALFORMED contract(${absoluteContract}): not valid JSON\n` };
  }
  const errors = validateAdoptedContract(contract);
  if (errors.length > 0) {
    return { status: 5, stdout: '', stderr: `MALFORMED contract(${absoluteContract}): ${errors.join(',')}\n` };
  }

  const statusResult = readCanonicalStatus({ root: root ?? cwd, statusFile: ctx.statusFile, spawn: ctx.spawn });
  if (statusResult.status !== 0) {
    return { status: 2, stdout: 'BLOCKED missing=canonical-status(prometheus kbd status failed)\n', stderr: '' };
  }
  const statusJson = statusResult.json;

  // --- identity ---
  const identityFail = [];
  if (contract.identity.projectId !== (statusJson?.projectId ?? '')) {
    identityFail.push(`projectId(contract=${contract.identity.projectId} canonical=${statusJson?.projectId ?? ''})`);
  }
  if (contract.identity.runId !== (statusJson?.runId ?? '')) {
    identityFail.push(`runId(contract=${contract.identity.runId} canonical=${statusJson?.runId ?? ''})`);
  }
  if (contract.identity.phaseId !== phase) {
    identityFail.push(`phaseId(contract=${contract.identity.phaseId} gate=${phase})`);
  }
  if (identityFail.length > 0) {
    return { status: 3, stdout: `REJECT-IDENTITY ${identityFail.join(',')}\n`, stderr: '' };
  }

  // --- adoption + staleness (a canonically bound phase is checked against its binding;
  // --- decision text is consulted only for unbound legacy phases) ---
  const rel = root ? repoRelative(root, absoluteContract) : absoluteContract;
  const missing = [];
  let currentDigest = contractDigest(contract);
  const disposition = ctx.dispositionFile || !ctx.statusFile
    ? readDisposition({ root: root ?? cwd, phase, dispositionFile: ctx.dispositionFile, spawn: ctx.spawn })
    : { status: 1 };
  const boundDigest = disposition.status === 0 ? disposition.json.binding?.contractDigest ?? null : null;
  if (boundDigest && boundDigest !== currentDigest) {
    return {
      status: 4,
      stdout:
        `REJECT-STALE contractDigest(bound=${boundDigest} contract=${currentDigest}) — a bound contract changes only ` +
        'through a signed amendment (kbd-contract-adopt.mjs --supersedes --amendment --signature)\n',
      stderr: '',
    };
  }
  // Plan → Execute needs a compatible writer for the adopted mode. Open
  // behavioral obligations are expected here; the writer selects them at dispatch.
  if (Object.hasOwn(contract, 'scenarioAdmission') || disposition.json?.binding?.scenarioAdmission != null) {
    if (!boundDigest || ctx.statusFile || ctx.dispositionFile) {
      return { status: 2, stdout: 'BLOCKED missing=live-bound-scenario-writer\n', stderr: '' };
    }
    const result = readScenarioReadiness({ root: root ?? cwd, phase, contractDigest: boundDigest, spawn: ctx.spawn });
    if (result.status !== 0) return { status: 2, stdout: '', stderr: result.stderr + '\n' };
  }
  const latest = boundDigest ? { digest: currentDigest } : latestAdoption(statusJson, rel);
  if (latest === 'ambiguous') {
    return {
      status: 2,
      stdout: `BLOCKED missing=adoption-unambiguous(multiple non-superseded adoption decisions for ${rel})\n`,
      stderr: '',
    };
  }
  if (latest === null) {
    missing.push(`adoption(no canonical adoption decision for ${rel})`);
  } else if (!boundDigest && latest.digest !== legacyContractDigest(contract)) {
    if (latest.digest !== currentDigest) {
      return {
        status: 4,
        stdout:
          `REJECT-STALE contractDigest(decision=${latest.digest} contract=${currentDigest}) ` +
          `planRevision(decision=${latest.planRevision}) — amend via kbd-contract-adopt.mjs --supersedes\n`,
        stderr: '',
      };
    }
  }

  // --- bound OpenSpec deltas (VLBV CR-04, contract v2) ---
  // A v2 contract stamps method.specDeltaDigest at adoption. Editing a bound requirement after
  // adoption changes the recomputed digest => REJECT-STALE until a signed amendment adopts it.
  const boundSpecDigest = contract.contractVersion === '2' ? contract.method?.specDeltaDigest ?? null : null;
  if (boundSpecDigest) {
    const nowSpecDigest = specDeltaDigest({ root: root ?? cwd, phase, status: statusJson });
    if (nowSpecDigest !== boundSpecDigest) {
      return {
        status: 4,
        stdout:
          `REJECT-STALE specDeltaDigest(bound=${boundSpecDigest} now=${nowSpecDigest ?? 'none'}) — a bound OpenSpec ` +
          'requirement changed; adopt the new deltas through a signed amendment (kbd-contract-adopt.mjs --supersedes --amendment --signature)\n',
        stderr: '',
      };
    }
  }

  // --- scenario coverage vs canonical phase tasks ---
  // tasks.json is an optional compatibility projection, not the task authority. Missing and
  // ambiguous owners are rejected; a stale file is never unioned into this set.
  const canonicalPhase = statusJson?.phases?.[phase];
  if (canonicalPhase && typeof canonicalPhase === 'object') {
    // Canonical tasks are a map keyed by task id (kbd-runtime `BTreeMap<String, Task>`).
    const have = Object.entries(canonicalPhase.changes ?? {}).flatMap(([change, value]) =>
      Object.values(value?.tasks ?? {}).map((task) => ({ id: task?.id, qualified: `${change}/${task?.id}` })));
    const uncovered = [];
    for (const scenario of contract.scenarioMatrix) {
      for (const owner of String(scenario.ownerTask).split('+')) {
        const count = have.filter((task) => task.id === owner || task.qualified === owner).length;
        if (count === 0) uncovered.push(`${scenario.id}:${owner}`);
        else if (count > 1) uncovered.push(`${scenario.id}:${owner}(ambiguous)`);
      }
    }
    if (uncovered.length > 0) missing.push(`coverage(${uncovered.join(',')})`);
  } else {
    missing.push('coverage(canonical phase tasks absent)');
  }

  if (missing.length > 0) {
    return { status: 2, stdout: `BLOCKED missing=${missing.join(',')}\n`, stderr: '' };
  }
  return {
    status: 0,
    stdout: `READY phase=${phase} contract=${rel} digest=${currentDigest ?? 'unknown'} planRevision=${statusJson?.planRevision ?? '?'}\n`,
    stderr: '',
  };
}
