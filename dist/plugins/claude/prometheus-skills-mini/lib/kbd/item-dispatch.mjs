import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson, gateId, sha256, prerequisiteMarker, receiptFor } from './worklist.mjs';
import { GATE_JSON_MARKER, MAX_OUTPUT_BYTES } from './item-context.mjs';
import { captureSeal } from './execution-gate/seals.mjs';
import { persistEvidenceSeal } from './execution-gate/authority.mjs';

export function candidateIdentity(root) {
  const git = args => {
    const out = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    return out.status === 0 ? out.stdout.trim() : null;
  };
  const tracked = git(['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude).kbd-orchestrator']);
  return { baseHead: git(['rev-parse', 'HEAD']), treeDigest: git(['rev-parse', 'HEAD^{tree}']), trackedClean: tracked === null ? null : tracked === '' };
}

/** A packet prerequisite may be skipped only when it passed on this exact, clean tracked tree. */
export function prerequisiteCurrent(context, scenarioId, prerequisite, candidate) {
  const markerFile = prerequisiteMarker(context.phaseDir, scenarioId, prerequisite.id);
  if (!fs.existsSync(markerFile) || !candidate.treeDigest || candidate.trackedClean !== true) return false;
  const marker = readJson(markerFile);
  const receipt = receiptFor(context.status, prerequisite.scope, context.phase);
  if (!receipt || receipt.outcome !== 'passed' || receipt.gateId !== marker.gateId || marker.treeDigest !== candidate.treeDigest) return false;
  return receipt.gateId === gateId({ projectId: context.status.projectId, runId: context.status.runId,
    scope: prerequisite.scope, sourceRevision: receipt.sourceRevision, argv: prerequisite.argv });
}

/** Run one bound command under a signed gate; returns the facts recorded in the attempt. */
export function dispatch(context, attemptDir, selected, attempt) {
  const out = spawnSync('prometheus', ['kbd', '--path', context.root, 'gate', 'run', '--kind', 'integration',
    '--scope', selected.scope, '--', ...selected.argv],
  { cwd: selected.position === undefined ? path.resolve(context.root, selected.cwd) : context.root, maxBuffer: MAX_OUTPUT_BYTES });
  const stdout = out.stdout ?? Buffer.alloc(0);
  const text = stdout.toString('utf8');
  const marker = text.lastIndexOf(GATE_JSON_MARKER);
  let gate = null;
  if (marker >= 0) {
    try {
      gate = JSON.parse(text.slice(marker));
    } catch {
      gate = null;
    }
  }
  const childOutput = gate ? Buffer.from(text.slice(0, marker), 'utf8') : stdout;
  const save = (name, bytes) => {
    fs.writeFileSync(path.join(attemptDir, name), bytes);
    return { path: name, sha256: sha256(bytes) };
  };
  const facts = {
    commandId: selected.id, kind: selected.kind, scope: selected.scope, argv: selected.argv, cwd: selected.cwd,
    gateId: gate?.gateId ?? null, outcome: gate?.outcome ?? 'unknown', exitCode: gate?.exitCode ?? null,
    summary: gate?.summary ?? gate?.reason ?? (out.error ? String(out.error.message) : 'gate runner returned no receipt'),
    runnerExit: out.status,
    stdout: save(`stdout-${selected.id}.txt`, childOutput), stderr: save(`stderr-${selected.id}.txt`, out.stderr ?? Buffer.alloc(0)),
  };
  if (!context.journal) persistEvidenceSeal(context, captureSeal(context.status, attempt, facts));
  return facts;
}
