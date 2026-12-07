// The event file is a portable mirror. Its bytes cannot authorize execution
// without a matching live, non-superseded decision in the native KBD history.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readCanonicalStatus, recordDecision } from '../contract-adopt.mjs';
import { hashFile, isDigest, sha256, stableJson } from '../item-contract.mjs';
import { gateDecision } from './decision.mjs';

function requireAuthority(ok, reason) {
  const result = gateDecision({ surface: 'runner', authorized: ok, reason });
  if (result.action === 'deny') throw new Error(result.reason);
}

function usableFile(root, name) {
  if (typeof name !== 'string' || path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) {
    throw new Error('Boundary inputs must use project-relative paths.');
  }
  const file = path.resolve(root, name);
  const real = fs.realpathSync(file);
  const relative = path.relative(fs.realpathSync(root), real);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ||
      !fs.statSync(real).isFile()) throw new Error('Boundary input must be a file inside the project.');
  return file;
}

function candidateFiles(root, selected) {
  if (selected.length) return [...new Set(selected)].sort();
  const git = spawnSync('git', ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { shell: false, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (git.status === 0) return [...new Set(git.stdout.split('\0').filter(name => name && !name.startsWith('.kbd-orchestrator/') &&
    !name.startsWith('.prometheus/') && !name.startsWith('node_modules/') && fs.lstatSync(path.join(root, name), { throwIfNoEntry: false })?.isFile()))].sort();
  // Legacy nongit projects have no index. Enroll ordinary source and fixture
  // files only. Callers can enumerate nested or nonstandard inputs with --source.
  const allowed = /\.(?:[cm]?[jt]sx?|json|feature|txt|rs|go|java|c|cpp|h|cs|swift|dart|kt|rb|py)$/i;
  return fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isFile() &&
    !entry.name.startsWith('.') && allowed.test(entry.name)).map(entry => entry.name).sort();
}

function fingerprint(root, files) {
  if (!files.length) throw new Error('No candidate input found. Name an input with --source.');
  return sha256(stableJson(files.map(name => {
    const digest = hashFile(usableFile(root, name));
    if (!digest) throw new Error('Boundary candidate input is unreadable.');
    return [name, digest];
  })));
}
const nativeId = (prefix, data) => prefix + '-' + sha256(stableJson(data)).slice(0, 40);
const summary = (prefix, data) => prefix + ' ' + sha256(stableJson(data));
const decision = (status, id) => {
  const rows = Object.values(status.decisions ?? {});
  return rows.some(row => row.supersedes === id) ? null : rows.find(row => row.id === id);
};

export function nativeGrantId(status, phase, event) {
  return nativeId('boundary-grant', [status.projectId, status.runId, phase, event.boundary,
    event.contractDigest, event.item ?? null, event.validationRepair ?? event.legacyRepair ?? null]);
}

export function bindGrant({root, phase, status, event, sources = [], spawn}) {
  requireAuthority(status.activePath?.phaseId === phase, 'Authorization needs the active canonical phase.');
  const files = candidateFiles(root, sources);
  const id = nativeGrantId(status, phase, event);
  const prior = decision(status, id);
  const authorizedAt = prior?.summary?.split(' ')[1] ?? event.authorizedAt;
  const grant = { ...event, authorizedAt, projectId: status.projectId, runId: status.runId, phase,
    candidate: { files, digest: fingerprint(root, files) } };
  const claim = summary('KBD-BOUNDARY ' + authorizedAt, grant);
  if (prior) {
    requireAuthority(prior.summary === claim, 'A different live boundary grant exists. Preserve the original candidate.');
    return { ...grant, decisionId: id };
  }
  const recorded = recordDecision({ root, id, commandId: id, summary: claim, spawn });
  requireAuthority(recorded.status === 0, recorded.stderr || 'Native boundary authorization refused.');
  const after = readCanonicalStatus({ root, spawn });
  requireAuthority(after.status === 0 && decision(after.json, id)?.summary === claim,
    'Another boundary authorization already occupies this native decision.');
  return { ...grant, decisionId: id };
}

export function currentGrantDecision(status, event) {
  const { decisionId, ...grant } = event ?? {};
  return typeof decisionId === 'string' && grant.projectId === status?.projectId && grant.runId === status.runId &&
    grant.phase === status.activePath?.phaseId &&
    decision(status, decisionId)?.summary === summary('KBD-BOUNDARY ' + grant.authorizedAt, grant);
}

export function checkGrant(context, grant, item) {
  requireAuthority(context.phase === context.status.activePath?.phaseId && !context.disposition.closure &&
    grant.projectId === context.status.projectId && grant.runId === context.status.runId && grant.phase === context.phase &&
    grant.contractDigest === context.binding.contractDigest && (grant.boundary === 'B4' || grant.boundary === 'B5' && grant.item === item) &&
    Object.hasOwn(context.binding.scenarioDigests ?? {}, item) && (!grant.eligibleItems || grant.eligibleItems.includes(item)) &&
    currentGrantDecision(context.status, grant),
    'No current canonical boundary authorization for this run, phase and item. Request owner authorization.');
  requireAuthority(isDigest(grant.candidate?.digest) && fingerprint(context.root, grant.candidate.files) === grant.candidate.digest,
    'The authorized boundary candidate changed. Request owner review.');
}

function consumption(event, item, kind, attemptId) {
  const id = nativeId('boundary-item', [event.decisionId, item]);
  return { id, claim: summary('KBD-BOUNDARY-ITEM', [event.decisionId, item, kind, attemptId]) };
}

export function sealObservation(context, item, attemptId, entry) {
  const { root, phase, binding, status } = context;
  const id = nativeId('boundary-verdict', [status.projectId, status.runId, phase, binding.contractDigest, item, attemptId]);
  const claim = summary('KBD-BOUNDARY-VERDICT', entry);
  const live = readCanonicalStatus({ root });
  requireAuthority(live.status === 0 && live.json.runId === status.runId && live.json.activePath?.phaseId === phase,
    'Cannot record an observation outside the current phase and run.');
  const existing = decision(live.json, id);
  if (existing) requireAuthority(existing.summary === claim, 'The original recorded verdict must be preserved.');
  else persistReservation(context, { id, claim });
}

export function checkRecordedRun(context, event, item, attemptId) {
  checkGrant(context, event, item);
  const { id, claim } = consumption(event, item, 'run', attemptId);
  requireAuthority(decision(context.status, id)?.summary === claim, 'No canonical dispatch reservation for this attempt.');
}

// Caller holds its reservation lock. A fresh status read also detects removal of
// a workspace ledger, which must never restore the native one-shot authority.
function reservation(context, event, item, kind, attemptId, replay) {
  const current = readCanonicalStatus({ root: context.root });
  requireAuthority(current.status === 0, 'Cannot read current boundary authority.');
  checkGrant({ ...context, status: current.json }, event, item);
  const { id, claim } = consumption(event, item, kind, attemptId);
  const prior = decision(current.json, id);
  if (prior) {
    requireAuthority(replay && prior.summary === claim, 'This item already consumed its boundary authorization.');
    return null;
  }
  return { id, claim };
}

function persistReservation(context, { id, claim }) {
  const result = recordDecision({ root: context.root, id, commandId: id, summary: claim });
  requireAuthority(result.status === 0, result.stderr || 'Native boundary reservation refused.');
  const after = readCanonicalStatus({ root: context.root });
  requireAuthority(after.status === 0 && decision(after.json, id)?.summary === claim, 'Boundary reservation changed before use.');
}

export function consumeGrant(context, event, items, kind, attemptId, replay = false) {
  const ids = Array.isArray(items) ? items : [items];
  const reservations = ids.map(id => reservation(context, event, id, kind, attemptId, replay));
  for (const row of reservations) if (row) persistReservation(context, row);
}
