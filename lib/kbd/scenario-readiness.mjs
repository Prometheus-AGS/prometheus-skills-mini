// Read the scenario decision and verify that the writer answered for this binding.
import { runPhaseCommand } from './phase-disposition.mjs';

export function readScenarioReadiness({ root, phase, contractDigest, spawn }) {
  const result = runPhaseCommand({ root, args: ['readiness', '--id', phase, '--json'], spawn });
  if (result.status !== 0) {
    return { status: result.status, stderr: 'Native scenario readiness unavailable: ' + (result.stderr.trim() || result.stdout.trim()) };
  }
  let view;
  try { view = JSON.parse(result.stdout); } catch { return { status: 3, stderr: 'Native phase readiness is not JSON' }; }
  if (view?.mode !== 'scenario-admission' || view.phaseId !== phase || view.contractDigest !== contractDigest
    || !Number.isSafeInteger(view.revision) || !Array.isArray(view.blockers)
    || !Array.isArray(view.unresolvedIds) || !Array.isArray(view.gateReasons)) {
    return { status: 3, stderr: 'Native readiness does not match the adopted phase contract. Check the installed runtime and reread the binding.' };
  }
  return { status: 0, view };
}
