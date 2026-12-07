// The four scenario verdicts remain evidence. Only an explicit CONTINUE dispatches a turn.
export function decideGoal({ base, context, pending, wait, limits, now, exhausted, phaseBudget, problem }) {
  const { scenarios, phase, firstRunFailures, owner } = base;
  const stop = (reason, nextAction, affected = []) => ({ ...base, result: 'STOP', reason, nextAction, affected });
  const proceed = nextAction => limits.atExecutionCeiling
    ? stop('BUDGET', 'Decide whether to extend the exhausted execution allowance or close the goal unmet.')
    : { ...base, result: 'CONTINUE', nextAction };
  if (problem) return stop('BLOCKED', problem);

  if (firstRunFailures > limits.failures)
    return stop('BUDGET', `Review ${firstRunFailures} first-run failures (threshold ${limits.failures}) and decide whether to amend the phase or close the goal unmet.`);
  const failed = scenarios.filter(entry => entry.verdict === 'FAIL');
  const blocked = scenarios.filter(entry => entry.verdict === 'BLOCKED');
  if (phaseBudget.outcome === 'exceeded') {
    return stop('BUDGET', `Review the exhausted phase budget (${phaseBudget.hits.join(', ')}) and decide whether to extend it or close the goal unmet.`);
  }
  if (exhausted || (limits.statedWait && wait && !pending && (now >= wait.deadline || wait.checks.length >= limits.checks))) {
    return stop('BUDGET', wait
      ? `Decide whether to extend the wait for ${wait.id} or leave the goal unmet. Last observation: ${wait.observation}`
      : 'Review the exhausted phase allowance and decide whether to extend it or close the goal unmet.');
  }
  if (failed.length) return stop('FAIL', 'Authorize an independently signed scoped B5 repair or close the goal unmet.', failed.map(s => s.id));
  if (blocked.length) return stop('BLOCKED', 'Decide how to resolve the recorded blocker or close the goal unmet.', blocked.map(s => s.id));
  if (pending) return stop('AWAITING_OWNER', pending);

  const { readiness, disposition, status, snapshot, b4, binding } = context;
  if (disposition.disposition === 'REFUSED_FAIL') return stop('FAIL', 'Review the refused closure and choose scoped B5 or close the goal unmet.');
  if (['REFUSED_BLOCKED', 'CLOSED_UNMET', 'CLOSED_SUPERSEDED'].includes(disposition.disposition))
    return stop('BLOCKED', `Review the recorded phase disposition ${disposition.disposition} and decide the disposition of the goal.`);
  if (readiness?.gateReasons.length) return stop('BLOCKED', `Resolve the native readiness gate: ${readiness.gateReasons.join(', ')}`);
  const ownerBlocker = readiness?.blockers.find(b => b.nextAction === 'resolve_scope' || b.owner === 'operator'
    || b.owner === owner || b.reasonCode === 'reviewer-judgment-required');
  if (ownerBlocker) return { ...stop('AWAITING_OWNER', ownerBlocker.requiredEvidence, [ownerBlocker.scenarioId]),
    owner: ownerBlocker.owner === 'operator' ? owner : ownerBlocker.owner };
  if (wait) {
    if (!limits.statedWait) return stop('AWAITING_OWNER', `Adopt a finite allowance for the outstanding job ${wait.id}.`);
    return proceed(`Wait for ${wait.id} until ${new Date(wait.deadline).toISOString()}; ${limits.checks - wait.checks.length} follow-up check(s) remain.`);
  }
  if (scenarios.length && scenarios.every(s => s.verdict === 'PASS')
    && (!readiness || ['close', 'terminal'].includes(readiness.nextAction))) {
    if (!['ok', 'at-ceiling'].includes(phaseBudget.outcome))
      return stop('BLOCKED', 'Reconcile the missing phase budget accounting before accepting the goal.');
    return { ...base, result: 'PASS', nextAction: 'End the goal session. Phase closure remains with the phase evaluator.' };
  }
  if (readiness?.nextAction === 'dispatch') return proceed(`Dispatch the authorized first run for ${readiness.selectedId}.`);
  if (readiness) return stop('BLOCKED', `Resolve native readiness for ${readiness.selectedId ?? phase}: ${readiness.nextAction}.`);
  if (status.activePath?.phaseId !== phase) return stop('AWAITING_OWNER', `Select the active phase for goal ${phase}.`);
  if (!snapshot.status?.implementationComplete) {
    if (status.activePath.taskId) return proceed(`Continue the active task ${status.activePath.taskId} within the adopted scope.`);
    return stop('AWAITING_OWNER', 'Select the next authorized implementation task.');
  }
  const next = scenarios.find(s => s.verdict === 'NOT_EXERCISED');
  const changes = Object.values(status.phases?.[phase]?.changes ?? {});
  if (next && b4?.contractDigest === binding.contractDigest && next.reason === 'never-run'
    && changes.length && changes.every(change => change.implementationStatus === 'complete')) {
    return proceed(`Exercise ${next.id} under the adopted first-run B4 packet.`);
  }
  return stop('AWAITING_OWNER', next
    ? `Decide the authorized route for the missing observation on ${next.id}.`
    : 'Adopt the required goal scenarios and their first-run authority.', next ? [next.id] : []);
}
