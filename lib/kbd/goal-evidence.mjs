import fs from 'node:fs';
import path from 'node:path';
import { goalAccounting } from './goal-accounting.mjs';
import { atomicWrite } from '../platform/atomic-write.mjs';
import { classicEntries, deriveWorklist, readLedger, readJson, hashFile, isDigest } from './worklist.mjs';

const failedProduct = reason => reason === 'user-outcome-failed';
const prereqFailed = c => ['build', 'run'].includes(c.kind) && c.outcome === 'failed';
const nativeHistoryDir = phaseDir => path.join(phaseDir, 'evidence', 'admissions');

function recordedAdmissionHistory(phaseDir) {
  const dir = nativeHistoryDir(phaseDir);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.json')).map(n => readJson(path.join(dir, n))) : [];
}

/** Keep each native decision for reflection even when native readiness advances to a later receipt. */
export function retainAdmission(context, view, scenarioId) {
  const blocker = view.blockers?.find(b => b.scenarioId === scenarioId);
  const receipt = blocker?.checkerReceipt ?? view.acceptedReceipts?.[scenarioId];
  if (!isDigest(receipt)) return;
  const dir = nativeHistoryDir(context.phaseDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, receipt + '.json');
  const record = { phase: context.phase, projectId: context.status.projectId, runId: context.status.runId,
    scenarioId, receipt, revision: view.revision, reason: blocker?.reasonCode ?? 'accepted' };
  try {
    fs.writeFileSync(file, JSON.stringify(record) + '\n', {flag: 'wx'});
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

function nativeScenarios(ids, view) {
  return ids.map(id => {
    const blocker = view.blockers.find(b => b.scenarioId === id);
    const accepted = view.acceptedReceipts?.[id];
    if (accepted && !view.unresolvedIds.includes(id) && !blocker) {
      return { id, verdict: 'PASS', evidence: [accepted], reason: 'accepted', nextAction: null };
    }
    const reason = blocker?.reasonCode ?? 'missing-admission';
    let verdict = 'BLOCKED';
    if (reason === 'unattempted' || reason === 'reviewer-judgment-required') verdict = 'NOT_EXERCISED';
    if (failedProduct(reason)) verdict = 'FAIL';
    return { id, verdict, evidence: [blocker?.checkerReceipt, blocker?.repairFailureReceipt].filter(Boolean),
      reason, nextAction: blocker?.nextAction ?? null, owner: blocker?.owner, requiredEvidence: blocker?.requiredEvidence };
  });
}

const sameRun = (record, state, phase) => record?.phase === phase && record.runId === state.runId
  && (!record.projectId || record.projectId === state.projectId);

function legacyScenarios(ctx, ids, ledger, classic) {
  const list = deriveWorklist({ ...ctx, projectRoot: ctx.root, ledger, classic });
  const damaged = list.open.find(item => item.reason.startsWith('evidence-seal('));
  if (damaged) throw new Error(damaged.id + ' ' + damaged.reason);
  return ids.map(id => {
    const latest = ledger.attempts[id]?.at(-1);
    const entries = latest ? [latest.observation?.entry].filter(Boolean) : classicEntries(classic, id, ids);
    const failure = latest?.attempt?.commands?.find(prereqFailed);
    const evidence = latest ? [latest.attempt?.attemptId, failure?.gateId, ...entries.map(s => s.evidence)].filter(Boolean)
      : entries.map(s => s.evidence).filter(Boolean);
    const open = list.open.find(s => s.id === id);
    let reason = open?.reason ?? 'accepted';
    if (!latest && entries.some(s => s.evidenceFiles?.some(f => hashFile(path.join(ctx.root, f.path)) !== f.sha256))) {
      reason = 'stale-evidence';
    }
    if (latest?.observation && reason === 'product-oracle-unmet') {
      const digests = Object.entries(latest.observation.sourceDigests ?? {});
      if (!digests.length || digests.some(([name, digest]) => hashFile(path.join(ctx.root, name)) !== digest)) {
        reason = 'stale-source(recorded failure)';
      } else {
        const captures = (latest.attempt.commands ?? []).flatMap(c => [c.stdout, c.stderr]).filter(Boolean);
        const refs = latest.observation.evidenceFiles ?? [];
        if (!refs.length || refs.some(f => !captures.some(c => c.path === f.path && c.sha256 === f.sha256)
            || hashFile(path.join(latest.dir, f.path)) !== f.sha256)) reason = 'stale-evidence';
      }
    }
    let verdict = 'BLOCKED';
    if (reason === 'accepted') verdict = 'PASS';
    if (reason === 'product-oracle-unmet') verdict = 'FAIL';
    if (['never-run','not-exercised','awaiting-observation','amended-scenario'].includes(reason)
        || reason.startsWith('stale-source')) verdict = 'NOT_EXERCISED';
    return { id, verdict, evidence, reason, nextAction: open?.nextAction ?? null };
  });
}

/** Record every impacted scenario beside the command receipt without creating phantom executions. */
export function recordBuildBlockers({snapshot, binding}, attempt, dir) {
  const failure = attempt.commands.find(c => c.kind === 'build' && ['failed','blocked'].includes(c.outcome));
  if (!failure) return;
  const command = snapshot.boundaryPacket.commands.find(c => c.kind === 'build' && c.id === failure.commandId);
  if (!command) throw new Error('failed build is absent from the adopted packet');
  const affected = command.scenarioIds?.length ? command.scenarioIds : Object.keys(binding.scenarioDigests);
  const record = { phase: attempt.phase, projectId: attempt.projectId, runId: attempt.runId,
    contractDigest: attempt.contractDigest, attemptId: attempt.attemptId, gateId: failure.gateId, commandId: failure.commandId,
    scenarios: affected.map(id => ({ id, verdict: 'BLOCKED', evidence: [failure.stdout.path, failure.stderr.path] })) };
  atomicWrite(path.join(dir, 'build-blockers.json'), JSON.stringify(record, null, 2) + '\n');
}

/** Read-only projection over bound receipts, including older classic and item evidence. */
export function readGoalEvidence(ctx) {
  const { phaseDir, phase, status, binding, snapshot, readiness } = ctx;
  const ids = Object.keys(binding.scenarioDigests ?? {});
  const ledger = readLedger(phaseDir);
  const classicPath = path.join(phaseDir, 'boundary-results.json');
  const classic = fs.existsSync(classicPath) ? readJson(classicPath) : null;
  if (binding.scenarioAdmission != null && !readiness) throw new Error('native scenario readiness is required');
  const scenarios = readiness ? nativeScenarios(ids, readiness) : legacyScenarios(ctx, ids, ledger, classic);
  const failures = new Set();
  const history = readiness ? recordedAdmissionHistory(phaseDir).filter(d => sameRun(d, status, phase)) : [];
  const firstNative = new Map();
  for (const event of history.sort((a,b) => a.revision - b.revision)) {
    if (!firstNative.has(event.scenarioId)) firstNative.set(event.scenarioId, event.reason);
  }
  const buildBlocks = new Map();
  for (const [id, entries] of Object.entries(ledger.attempts)) {
    for (const {attempt, observation} of entries) {
      if (!sameRun(attempt, status, phase)) continue;
      const firstRun = attempt.boundary === 'B4';
      if (firstRun && observation?.attemptId === attempt.attemptId && observation.entry?.status === 'FAIL') {
        failures.add('scenario:' + id);
      }
      for (const cmd of attempt.commands ?? []) {
        if (firstRun && prereqFailed(cmd)) failures.add('prerequisite:' + (cmd.gateId ?? attempt.attemptId + ':' + cmd.commandId));
        if (cmd.kind !== 'build' || !['failed','blocked'].includes(cmd.outcome) || attempt.contractDigest !== binding.contractDigest) continue;
        const build = snapshot?.boundaryPacket?.commands?.find(c => c.id === cmd.commandId && c.kind === 'build');
        if (!build) continue;
        for (const dependent of build.scenarioIds?.length ? build.scenarioIds : ids) {
          const earlier = buildBlocks.get(dependent);
          if (!earlier || earlier.attempt.createdAt < attempt.createdAt) buildBlocks.set(dependent, { attempt, cmd });
        }
      }
    }
  }
  for (const item of scenarios) {
    const build = buildBlocks.get(item.id);
    const repaired = build && ledger.attempts[item.id]?.some(({attempt}) => sameRun(attempt, status, phase)
      && attempt.boundary === 'B5' && attempt.createdAt > build.attempt.createdAt);
    if (build && !repaired) {
      item.verdict = 'BLOCKED';
      item.reason = 'prerequisite-failed(' + build.cmd.commandId + ')';
      item.evidence = [build.attempt.attemptId, build.cmd.gateId].filter(Boolean);
      item.nextAction = null;
    }
    if (readiness && failedProduct(firstNative.get(item.id) ?? item.reason)) failures.add('scenario:' + item.id);
  }
  if (!readiness && sameRun(classic, status, phase)) {
    for (const id of ids) {
      for (const entry of classicEntries(classic, id, ids)) {
        if (entry.boundary === 'B5') continue;
        if (entry.status === 'FAIL') failures.add('scenario:' + id);
        if (entry.failedBuildReceipt) failures.add('prerequisite:' + entry.failedBuildReceipt);
      }
    }
  }
  return { scenarios, firstRunFailures: failures.size, ...goalAccounting(ctx, ledger, classic) };
}
