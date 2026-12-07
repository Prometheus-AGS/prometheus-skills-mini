// Phase-wide cumulative meters. A repair can supersede acceptance evidence,
// but may never reset already consumed time, calls, repairs or no-progress turns.
const known = meter => meter && ['estimate','measured'].includes(meter.class)
  && Number.isSafeInteger(meter.value) && meter.value >= 0;

export function mergeAccounting(reports, source) {
  const values = {};
  const floors = {};
  for (const report of reports.filter(Boolean)) {
    for (const [dimension, floor] of Object.entries(report.highWater ?? {})) {
      if (Number.isSafeInteger(floor) && floor >= 0) floors[dimension] = Math.max(floors[dimension] ?? 0, floor);
    }
    for (const [dimension, meter] of Object.entries(report.values ?? {})) {
      if (known(meter)) floors[dimension] = Math.max(floors[dimension] ?? 0, meter.value);
      const previous = values[dimension];
      if (!known(meter) || previous?.class === 'unknown') values[dimension] = { value: null, class: 'unknown' };
      else values[dimension] = { value: Math.max(previous?.value ?? 0, meter.value),
        class: previous?.class === 'estimate' || meter.class === 'estimate' ? 'estimate' : 'measured' };
    }
  }
  return Object.keys(values).length ? { source, values, highWater: floors } : null;
}

function canonicalMeters(meters) {
  return { values: Object.fromEntries(Object.entries(meters ?? {}).map(([dimension, entry]) =>
    [dimension, Number.isSafeInteger(entry) ? { value: entry, class: 'measured' } : entry])) };
}

export function goalAccounting(ctx, ledger, classic) {
  const reports = [];
  const sameRun = record => record?.phase === ctx.phase && record.runId === ctx.status.runId
    && (!record.projectId || record.projectId === ctx.status.projectId);
  // A stale contract's consumption in this run is still spent. Reject reports
  // from a different run, even if the same phase identifier was reused.
  if (sameRun(classic) && classic.budgetConsumption?.source?.trim()) reports.push(classic.budgetConsumption);
  let repairAttempts = 0;
  let ledgerSeen = false;
  for (const {attempt, observation} of Object.values(ledger.attempts).flat()) {
    if (!sameRun(attempt)) continue;
    ledgerSeen = true;
    if (attempt.boundary === 'B5') repairAttempts++;
    if (observation?.attemptId === attempt.attemptId && observation.budgetConsumption?.source?.trim()) reports.push(observation.budgetConsumption);
  }
  if (ledgerSeen) reports.push(canonicalMeters({repairAttempts}));
  const authoritative = ctx.status?.phaseClosure?.phases?.[ctx.phase]?.consumptionHighWater;
  reports.push(canonicalMeters(authoritative), canonicalMeters(ctx.disposition?.consumptionHighWater),
    canonicalMeters(ctx.readiness?.terminal?.budgetConsumption));
  const budgetConsumption = mergeAccounting(reports, 'cumulative phase receipts and canonical high-water marks');
  return { budgetConsumption, budgetHighWater: budgetConsumption?.highWater ?? {} };
}
