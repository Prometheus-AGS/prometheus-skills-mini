import fs from 'node:fs';
import path from 'node:path';
import { findKbdRoot, readCanonicalStatus } from '../contract-adopt.mjs';
import { readDisposition } from '../phase-disposition.mjs';
import { readScenarioReadiness } from '../scenario-readiness.mjs';
import { readGoalEvidence } from '../goal-evidence.mjs';
import { phaseDirectory } from '../reconcile-artifacts.mjs';
import { hashFile, isDigest, readJson } from '../item-contract.mjs';
import { budgetPredicate, computeCeilings } from '../adopted-contract.mjs';
import { prepareOwnerDecision, verifyOwnerDecision, verifyRetainedOwnerDecision } from './owner-resolution.mjs';
import { spawnExecutable } from '../../platform/spawn.mjs';
import { decideGoal } from './decision.mjs';
import { goalSession, updateWait } from './session.mjs';

function boundContext(root, phaseDir, phase, status) {
  const disposition = readDisposition({ root, phase });
  if (disposition.status) throw new Error(disposition.stderr.trim());
  const binding = disposition.json.binding;
  if (!isDigest(binding?.contractDigest)) throw new Error('Adopt the phase contract and decide whether to resume this goal.');
  const file = path.join(phaseDir, 'adopted', binding.contractDigest + '.json');
  if (hashFile(file) !== binding.contractDigest) throw new Error('Restore the current bound contract snapshot.');
  const snapshot = readJson(file);
  if (snapshot.identity?.projectId !== status.projectId || snapshot.identity?.runId !== status.runId || snapshot.identity?.phaseId !== phase)
    throw new Error('Reconcile the bound snapshot with the current project, run and phase.');
  let readiness = null;
  if (binding.scenarioAdmission != null) {
    const native = readScenarioReadiness({ root, phase, contractDigest: binding.contractDigest });
    if (native.status || native.view.revision !== status.revision) throw new Error(native.stderr || 'Reconcile the native readiness revision.');
    readiness = native.view;
  } else if (!status.latestGateReceipts) {
    const inspection = spawnExecutable('prometheus', ['kbd', '--path', root, 'validation', 'inspect']);
    if (!inspection.status && !inspection.error) {
      const view = JSON.parse(inspection.stdout);
      if (['projectId','runId','revision','planRevision'].every(k => view[k] === status[k]))
        status = { ...status, focusedGrants: view.focusedGrants, latestGateReceipts: view.latestGateReceipts, activeGates: view.activeGates };
    }
  }
  const auth = path.join(phaseDir, 'boundary-authorization.json');
  const b4 = fs.existsSync(auth) && readJson(auth).events.find(e => e.boundary === 'B4' && e.contractDigest === binding.contractDigest);
  return { root, phaseDir, phase, binding, snapshot, status, disposition: disposition.json, readiness, b4 };
}

export function checkGoal(options) {
  const { phase, record } = options;
  if (!phase?.split('::').every(s => /^[a-z0-9][a-z0-9._-]*$/.test(s))) throw new Error('Provide a valid --phase ID.');
  const root = findKbdRoot(options.project ?? process.cwd());
  if (!root) throw new Error('The project has no KBD root.');
  const canonical = readCanonicalStatus({ root });
  const status = canonical.json;
  const phaseDir = phaseDirectory(root, phase, status);
  if (!fs.existsSync(phaseDir)) throw new Error('Unknown phase directory.');
  return goalSession(phaseDir, record, previous => {
    const now = Date.now();
    let context, evidence, problem;
    try {
      if (canonical.status) throw new Error(canonical.stderr);
      context = boundContext(root, phaseDir, phase, status);
      evidence = readGoalEvidence(context);
    } catch (error) {
      problem = `Resolve the evidence blocker and decide whether to resume: ${error.message}`;
    }
    const snapshot = context?.snapshot;
    const digest = context?.binding.contractDigest;
    const sameRun = status && previous?.runId === status.runId && previous.projectId === status.projectId;
    const sameContract = sameRun && previous.contractDigest === digest;
    const owner = snapshot?.decisionOwner || previous?.decision?.owner || 'project owner';
    const budgets = snapshot?.budgets ?? {};
    const ceilings = computeCeilings(budgets);
    const highWater = evidence?.budgetHighWater ?? status?.phaseClosure?.phases?.[phase]?.consumptionHighWater ?? {};
    const usage = { ...evidence?.budgetConsumption?.values };
    for (const [key, value] of Object.entries(highWater)) {
      if (Number.isFinite(value) && value >= (usage[key]?.value ?? 0)) usage[key] = { class: 'measured', value };
    }
    const phaseBudget = budgetPredicate(snapshot, evidence?.budgetConsumption);
    const dimensions = { timeMinutes: 'timeMinutes', toolCalls: 'toolCalls', repairAttempts: 'repairAttempts', noProgress: 'noProgressLimit' };
    const exceeded = Object.entries(dimensions).filter(([key, ceiling]) => (usage[key]?.value ?? 0) > ceilings[ceiling]);
    if (exceeded.length) {
      phaseBudget.outcome = 'exceeded';
      phaseBudget.hits = exceeded.map(([key, ceiling]) => `${key} ${usage[key].value} > ${ceilings[ceiling]}`);
    }
    const timeUsed = usage.timeMinutes?.value ?? 0;
    const limits = { minutes: Math.min(budgets.jobWaitMinutes ?? 10, Math.max(0, ceilings.timeMinutes - timeUsed)),
      checks: budgets.jobFollowUpChecks ?? 2, failures: budgets.firstRunFailureLimit ?? 1,
      atExecutionCeiling: ['timeMinutes','toolCalls','noProgress'].some(k => (usage[k]?.value ?? -1) >= ceilings[dimensions[k]]),
      statedWait: budgets.jobWaitMinutes != null && budgets.jobFollowUpChecks != null };
    let wait = sameRun ? previous.wait : null;
    let pending = sameContract ? previous.pending : null;
    let ownerResolution = sameContract ? previous.ownerResolution : null;
    if (!problem && ownerResolution) {
      try {
        ownerResolution = verifyRetainedOwnerDecision(context, ownerResolution);
      } catch (error) {
        problem = `Restore the owner's signed decision and its original STOP receipt: ${error.message}`;
        ownerResolution = null;
      }
    }
    if (options.prepare || options.resolve) {
      if (problem || !sameContract) throw new Error('An owner decision needs the current binding and its recorded STOP.');
      const request = { context, previous, disposition: options.prepare || options.resolve,
        approver: options.approver, signatureFile: options.signature };
      if (options.prepare) return { decision: prepareOwnerDecision(request) };
      ownerResolution = verifyOwnerDecision(request);
      pending = null;
    }
    if (!problem) {
      wait = updateWait(wait, options, limits, now);
      if (wait) wait = { ...wait, deadline: Math.min(wait.firstSeenAt + (budgets.jobWaitMinutes ?? 10) * 60000,
        now + limits.minutes * 60000, sameContract ? wait.deadline : Infinity) };
      pending = options.pending || pending;
    }
    const firstRunFailures = Math.max(evidence?.firstRunFailures ?? 0, sameRun ? previous.decision.firstRunFailures : 0);
    const base = { phase, projectId: status?.projectId ?? null, runId: status?.runId ?? null,
      contractDigest: digest ?? null, owner, scenarios: evidence?.scenarios ?? [], firstRunFailures,
      firstRunFailureLimit: limits.failures, wait };
    let decision = decideGoal({ base, context, pending, wait, limits, now, phaseBudget, problem,
      exhausted: wait && !pending && limits.statedWait && (limits.minutes <= 0 || limits.atExecutionCeiling) });
    if (!problem && ownerResolution?.disposition === 'close-unmet') {
      const original = readJson(path.join(phaseDir, 'evidence', 'goal-decisions', ownerResolution.stopDigest + '.json'));
      decision = { ...original, nextAction: `Owner ${ownerResolution.approver} closed the goal unmet.`,
        ownerResolution: { disposition: 'close-unmet', stopDigest: ownerResolution.stopDigest } };
    }
    // Keep the prior wait and owner decision recoverable during a transient canonical read failure.
    if (problem && previous) return { ...previous, decision: { ...decision, firstRunFailures: previous.decision.firstRunFailures, wait: previous.wait } };
    return { schemaVersion: 1, projectId: base.projectId, runId: base.runId, contractDigest: digest ?? null, pending, wait, ownerResolution, decision };
  });
}
