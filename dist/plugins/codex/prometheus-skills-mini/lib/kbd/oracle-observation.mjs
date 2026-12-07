// Reconstruct the negative-control comparison from the command selected in the bound
// packet, canonical gate disposition and the exact bytes captured by the item runner.
import fs from 'node:fs';
import path from 'node:path';
import { gateId, receiptFor, sha256 } from './item-contract.mjs';
import { assertOracleFiles, assertPreparedOracleFiles, compareControl, matchesOutput } from './oracle-contract.mjs';

function checkedCapture(dir, facts) {
  const name = 'stdout-' + facts.commandId + '.txt';
  if (facts.stdout?.path !== name) throw new Error('control or scenario stdout is not the runner capture');
  const bytes = fs.readFileSync(path.join(dir, name));
  if (sha256(bytes) !== facts.stdout.sha256) throw new Error('captured stdout changed after dispatch');
  return bytes;
}

export function itemOracleObservation({ context, scenarioId, selected, attempt, dir, verdict, cited }) {
  const scenario = context.snapshot.scenarioMatrix.find(item => item.id === scenarioId);
  const mustPass = verdict === 'PASS';
  try {
    if (mustPass) {
      assertOracleFiles(context.root, scenario, true);
      if (attempt.focusedGrantSha256) assertPreparedOracleFiles(scenario, context.status.focusedGrants?.[attempt.focusedGrantSha256]?.manifest);
    }
    if (attempt.scenarioDigest !== context.binding.scenarioDigests[scenarioId]
        || attempt.runId !== context.status.runId || attempt.phase !== context.phase || attempt.projectId !== context.status.projectId) {
      throw new Error('attempt does not belong to the currently adopted scenario');
    }
    const control = selected.find(command => command.kind === 'negativeControl' && command.id === scenario.negativeControl?.commandRef);
    if (!control) throw new Error('adopted control command missing from this attempt');
    const facts = attempt.commands.find(command => command.commandId === control.id && command.scope === control.scope);
    const receipt = receiptFor(context.status, control.scope, context.phase);
    if (!facts?.gateId || !receipt || facts.gateId !== receipt.gateId || !['passed', 'failed'].includes(receipt.outcome)
        || !Number.isInteger(receipt.exitCode) || facts.exitCode !== receipt.exitCode || facts.outcome !== receipt.outcome
        || gateId({ projectId: context.status.projectId, runId: context.status.runId, scope: control.scope,
          sourceRevision: receipt.sourceRevision, argv: control.argv }) !== receipt.gateId) {
      throw new Error('missing exact canonical finish for adopted control ' + control.id);
    }
    const bytes = checkedCapture(dir, facts);
    const result = { ...compareControl(scenario, bytes, receipt.exitCode), gateId: receipt.gateId, stdoutPath: facts.stdout.path };
    if (mustPass) {
      if (!cited.includes(facts.stdout.path)) throw new Error('evidence must cite the captured control stdout');
      if (!result.matches) throw new Error('captured control does not match the adopted negative-control predicate');
      if (scenario.oracle?.comparator === 'output-regex') {
        const pattern = new RegExp(scenario.oracle.observation, 'u');
        const cases = selected.filter(entry => entry.kind === 'scenario');
        if (!cases.length || !cases.every(entry => {
          const ran = attempt.commands.find(c => c.commandId === entry.id && c.scope === entry.scope);
          return ran && cited.includes(ran.stdout?.path) && matchesOutput(pattern, checkedCapture(dir, ran));
        })) throw new Error('captured scenario output does not match the adopted positive oracle');
        if (matchesOutput(pattern, bytes)) throw new Error('negative control also satisfies the positive oracle');
      }
    }
    return result;
  } catch (error) {
    if (mustPass) throw error;
    return { matches: null, reason: error.message };
  }
}
