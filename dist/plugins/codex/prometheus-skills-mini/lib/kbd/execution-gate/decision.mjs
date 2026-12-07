// Both host interception and the pack runner use this decision. Only the native
// runner can reserve a boundary. A hook never hands an unmetered shell a grant.
export function gateDecision({ surface, mode, phase, state, gap, operation, authorized = false, reason }) {
  if (surface === 'runner') {
    return authorized ? { action: 'allow' } : { action: 'deny', reason: reason || 'Current boundary authority is required.' };
  }
  if (mode === 'off') return { action: 'allow' };
  if (gap) return { action: 'gap', reason: gap };
  if (!operation) return { action: 'allow' };
  const next = operation === 'edit' ? reason : 'Continue generation or use kbd-item-run.mjs with current boundary authority.';
  return { action: mode === 'observe' ? 'observe' : 'deny', reason: `Phase ${phase} (${state}). ${next}` };
}
