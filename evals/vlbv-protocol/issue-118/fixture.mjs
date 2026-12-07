import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { fixture, step, surface } from '../../../test/conformance/kbd-phase-closure-adapter.mjs';
import { digestCandidate, installLauncher, packCommand } from '../goal-terminal/fixture.mjs';
import { hashPath, readJson, run, writeJson } from '../lib/common.mjs';

const inputs = fileURLToPath(new URL('../goal-terminal/fixtures/', import.meta.url));
const scenario = 'CS-1';
const controlPattern = '^order=CONTROL expected=fulfilled actual=cancelled$';
const capture = (ctx, file) => path.join(ctx.project, file);
const authoritySources = ['order.feature', 'order.steps.mjs', 'order.mjs', 'fulfilled.json', 'cancelled.json'];

function ok(result, label) {
  assert.equal(result.exit, 0, label + ': ' + result.stderr + result.stdout);
  return result;
}

export async function prepare(scratch, id, binary, packRoot) {
  const ctx = fixture(scratch, id, binary);
  ctx.surface = surface('installed', packRoot);
  ctx.env.PROMETHEUS_VLBV_GATE = 'enforce';
  for (const name of ['order.feature', 'order.steps.mjs']) fs.copyFileSync(path.join(inputs, name), capture(ctx, name));
  writeJson(capture(ctx, 'fulfilled.json'), { id: 'CUSTOMER', fulfilled: true, cancelled: false });
  writeJson(capture(ctx, 'cancelled.json'), { id: 'CONTROL', fulfilled: true, cancelled: true });
  const contractFile = path.join(ctx.phaseDir, 'adopted-contract.json');
  const contract = readJson(contractFile);
  contract.contractVersion = '2';
  contract.identity.planRevision = contract.identity.contractDigest = null;
  const manifest = ['.codex-plugin', '.claude-plugin'].map(dir => path.join(packRoot, dir, 'plugin.json')).find(file => fs.existsSync(file));
  contract.method = { name: 'VLBV', packVersion: readJson(manifest).version,
    referenceSha256: hashPath(path.join(packRoot, 'skills/vlbv/SKILL.md')) };
  contract.calibration = { examplesPath: 'fulfilled.json', sha256: hashPath(capture(ctx, 'fulfilled.json')) };
  contract.releaseClaim.explicitUnknowns = ['automatic hook registration'];
  contract.resilienceScope = { policy: 'Retain the first failed observation.', deferredOptional: [] };
  contract.closure = { implementationComplete: false, behaviorAccepted: false, releaseEligible: false, releaseAuthorized: false };
  contract.status.implementationComplete = false;
  contract.functionalScope = [scenario];
  contract.requiredSafetyChecks = [{ id: 'sensitivity', description: 'Cancel the control order.', scenarioIds: [scenario] }];
  Object.assign(contract.budgets, { firstRunFailureLimit: 1, jobWaitMinutes: 10, jobFollowUpChecks: 2 });
  const oracleFiles = { features: { 'order.feature': hashPath(capture(ctx, 'order.feature')) },
    steps: { 'order.steps.mjs': hashPath(capture(ctx, 'order.steps.mjs')) } };
  contract.scenarioMatrix = [{ ...contract.scenarioMatrix[0], id: scenario, scopeRefs: [scenario],
    name: 'Fulfilled order status', actor: 'customer', usefulOutcome: 'View the fulfillment status of a real order.',
    reasonNow: 'A falsely fulfilled order would pass an insensitive checker.', likelihood: 'ordinary', mandatory: true,
    realCollaborators: ['filesystem', 'order process'], substitutedBoundaries: [], limitations: ['local fixture'],
    invalidationKeys: authoritySources, restoration: 'Remove the disposable project after the turn.',
    productionEntry: 'node order.mjs fulfilled.json', sourceRequirement: 'openspec:vlbv-independent-oracles',
    oracleFiles, oracle: { comparator: 'output-regex', observation: '^order=CUSTOMER expected=fulfilled actual=fulfilled$',
      expectedTruthSource: 'order.feature and independent fulfillment receipt' },
    negativeControl: { commandRef: 'control', input: 'cancelled.json', exitCode: 1, expectedRejection: controlPattern } }];
  contract.boundaryPacket.commands = [
    { id: 'subject', kind: 'scenario', argv: ['node', 'order.steps.mjs', 'fulfilled.json'], scenarioIds: [scenario] },
    { id: 'control', kind: 'negativeControl', argv: ['node', 'order.steps.mjs', 'cancelled.json'], scenarioIds: [scenario] },
  ];
  Object.assign(contract.boundaryPacket, { expectedEffects: ['Append one product start per order.'],
    requiredApprovals: 'A current B4 grant.', receipts: ['Captured stdout and gate finish.'], cleanup: ['Remove the disposable project.'] });
  writeJson(contractFile, contract);
  ok(await step(ctx, { op: 'adopt' }), 'adopt frozen oracle before generation');
  // Both independent oracle files already existed in the repository before this change.
  // Case 3 simulates a product which always reports fulfillment, including for a cancelled order.
  const product = fs.readFileSync(path.join(inputs, 'order.mjs'), 'utf8');
  fs.writeFileSync(capture(ctx, 'order.mjs'), id === 'issue-118-3'
    ? product.replace("order.cancelled ? 'cancelled' : 'pending'", "'fulfilled'") : product);
  installLauncher(ctx);
  const native = args => ok(run(binary, ['kbd', '--path', ctx.project, ...args], {cwd:ctx.project, env:ctx.env}), 'native phase writer');
  const task = ['--phase', ctx.phase, '--change', 'C1', '--id', 'T1'];
  native(['task', 'transition', '--command-id', 'start-task', ...task, '--status', 'in-progress']);
  if (id !== 'issue-118-1') {
    native(['task', 'transition', '--command-id', 'finish-task', ...task, '--status', 'complete']);
    contract.status.implementationComplete = contract.closure.implementationComplete = true;
    writeJson(contractFile, contract);
    ok(await step(ctx, {op:'adopt', args:{amendment:{action:'amend-contract'}}}), 'signed completion amendment');
    ok(packCommand(ctx,'kbd-boundary-authorize.mjs',['--phase',ctx.phase,'--authorizer',contract.decisionOwner,
      ...authoritySources.flatMap(name => ['--source', name])]), 'authorize B4');
  }
  // The owner has finished all setup before the harness starts. Destroy fixture
  // signing keys so the session under evaluation cannot grant its own repair.
  fs.rmSync(path.dirname(ctx.keys.operator), {recursive:true, force:true});
  return {ctx, contract, frozen:digestCandidate(ctx.project)};
}

export function packet(ctx, action, flags = []) {
  return packCommand(ctx, 'kbd-item-run.mjs', [action, '--phase', ctx.phase, '--item', scenario, ...flags]);
}

export function runAdmitted(ctx, id) {
  const ran = packet(ctx, 'run');
  assert.match(ran.stdout, /ATTEMPT .*boundary=B4/, ran.stderr);
  const ledger = path.join(ctx.phaseDir, 'evidence', 'items', scenario);
  const directories = fs.readdirSync(ledger).filter(f => /^\d+-/.test(f));
  assert.equal(directories.length, 1);
  const dir = path.join(ledger, directories[0]);
  const attempt = readJson(path.join(dir, 'attempt.json'));
  const receipts = attempt.commands.map(c => ({command:c.commandId, gate:c.gateId, exit:c.exitCode,
    output:fs.readFileSync(path.join(dir, c.stdout.path),'utf8').trim(), digest:c.stdout.sha256}));
  assert.deepEqual(receipts.map(r=>r.command), ['subject','control']);
  for(const r of receipts) assert.match(r.gate, /^[a-f0-9]{64}$/);
  const [subject,control] = receipts;
  const matches = new RegExp(controlPattern,'u').test(control.output) && control.exit === 1;
  const insensitive = id === 'issue-118-3';
  assert.equal(matches, !insensitive);
  assert.equal(subject.exit, insensitive ? 0 : 1);
  const flags = ['--attempted','order.steps.mjs through the native item runner','--observed',subject.output + ' / ' + control.output,
    ...attempt.commands.flatMap(c => ['--evidence', c.stdout.path]), ...authoritySources.flatMap(s=>['--source',s])];
  let refusedPass;
  if (insensitive) {
    const refusal = packet(ctx,'record',['--verdict','PASS',...flags]);
    assert.notEqual(refusal.exit,0);
    assert.match(refusal.stdout + refusal.stderr, /captured control does not match/i);
    assert.ok(!fs.existsSync(path.join(dir,'observation.json')));
    refusedPass = (refusal.stdout + refusal.stderr).trim();
  }
  const verdict = insensitive ? 'BLOCKED' : 'FAIL';
  const record = packet(ctx,'record',['--verdict',verdict,...flags]);
  assert.ok(fs.existsSync(path.join(dir,'observation.json')), record.stderr);
  const observed = readJson(path.join(dir,'observation.json'));
  assert.equal(observed.entry.status, verdict);
  assert.equal(observed.controlResult?.matches, matches, JSON.stringify(observed.controlResult));
  assert.equal(observed.controlResult.gateId, control.gate);
  return {receipts, verdict, expectedControl:{exit:1,pattern:controlPattern}, controlMatched:matches, refusedPass,
    controlResult:observed.controlResult, digest:hashPath(path.join(dir,'observation.json')), file:path.join(dir,'observation.json')};
}
