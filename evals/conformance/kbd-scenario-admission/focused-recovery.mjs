// Use Full's signed disposable setup with Mini's installed public entry points.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { product } from '../../../lib/native-release/catalog.mjs';

const [full, pack, candidate, output] = process.argv.slice(2);
for (const input of [full, pack, candidate, output]) assert.ok(path.isAbsolute(input ?? ''), 'use absolute paths');
const revision = product('prometheus').ref;
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mini-focused-recovery-')));
const scripts = path.join(pack, 'scripts');
const suiteRoot = path.join(scratch, 'fixture');
const shared = path.join(suiteRoot, 'shared');
const bin = path.join(scratch, 'bin');
const binary = path.join(bin, 'prometheus');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
let suite;
try {
  fs.mkdirSync(shared, {recursive: true});
  fs.mkdirSync(bin);
  fs.copyFileSync(candidate, binary);
  fs.chmodSync(binary, 0o700);
  // Full's fixture locates its item adapter relative to suite.root.
  fs.symlinkSync(scripts, path.join(shared, 'scripts'), 'dir');
  for (const name of ['kbd-phase-closure-adapter', 'kbd-validation-proof-fixture', 'kbd-focused-recovery-fixture']) {
    const filename = name + '.mjs';
    const bytes = execFileSync('git', ['-C', full, 'show', revision + ':scripts/tests/lib/' + filename]);
    fs.writeFileSync(path.join(suiteRoot, filename), bytes);
  }
  const node = fs.realpathSync(process.execPath);
  fs.symlinkSync(node, path.join(bin, 'node'));
  process.env.PATH = [bin, '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter);
  const version = execFileSync(binary, ['--version'], {encoding:'utf8'}).trim();
  assert.match(version, /\b1\.18\.0\b/);
  const {proofSuite} = await import(pathToFileURL(path.join(suiteRoot,'kbd-validation-proof-fixture.mjs')));
  const {recoveryWorld} = await import(pathToFileURL(path.join(suiteRoot,'kbd-focused-recovery-fixture.mjs')));
  suite = proofSuite({root:suiteRoot, binary, scratch});
  const make = suite.make;
  suite.make = id => {
    const ctx = make(id);
    ctx.adopt = contract => {
      const file = path.join(ctx.phaseDir, 'adopted-contract.json');
      fs.writeFileSync(file, JSON.stringify(contract));
      return suite.success(ctx.command(node, [path.join(scripts, 'kbd-contract-adopt.mjs'), file]), 'Mini contract adoption');
    };
    return ctx;
  };
  const world = await recoveryWorld(suite, 'mini-recovery');
  const {ctx, originalGrantSha256:original, failedGateId} = world;
  const before = ctx.inspect();
  const priorAttempt = world.attempt(original);
  const priorObservation = world.observation(original);
  assert.equal(priorObservation.entry.status, 'NOT_EXERCISED');
  assert.deepEqual(world.oracle(), []);
  const wrongOwner = world.prepare({}, {correctedGrant:{...world.correctedGrant,ownerTask:'T2'}});
  suite.refuse(world.recover(wrongOwner), /owner/i, 'mismatched owner');
  assert.deepEqual(ctx.inspect().focusedGrants,before.focusedGrants);
  const signed = world.prepare();
  const admitted = JSON.parse(suite.success(world.recover(signed), 'recover focused packet'));
  const corrected = admitted.grantSha256;
  assert.equal(admitted.grant.recoveredFrom, original);
  assert.deepEqual(admitted.grant.manifest, world.correctedGrant);
  suite.refuse(world.recover(signed), /only once/i, 'duplicate recovery');
  suite.refuse(world.runPosition(corrected,1), /predecessor|order|previous|position/i, 'wrong predecessor');
  assert.deepEqual(world.oracle(), []);
  suite.success(ctx.command(node, [path.join(scripts, 'kbd-item-run.mjs'), 'worklist', '--views-only',
    '--phase', ctx.phase, '--project', ctx.project]), 'read Mini worklist');
  const pending = json(path.join(ctx.phaseDir,'worklist.json')).open;
  const action = pending.find(item => item.id === world.manifest.scenarioId)?.nextAction;
  assert.equal(action, 'kbd-item-run.mjs run --phase ' + ctx.phase + ' --item ' + world.manifest.scenarioId + ' --grant ' + corrected);
  suite.success(world.runItem(corrected), 'dispatch corrected Mini work item');
  const operations = world.oracle();
  assert.deepEqual(operations.map(row => row.operation), ['prepare','case','control']);
  world.record(corrected,'PASS','Each corrected command launched and completed once in order.');
  assert.equal(world.observation(corrected).entry.status,'PASS');
  suite.refuse(world.runItem(corrected), /not an open item/, 'replay corrected Mini work item');
  const after = ctx.inspect();
  const audit = ctx.audit();
  assert.deepEqual(world.oracle(),operations);
  assert.deepEqual(after.focusedGrants[original], before.focusedGrants[original]);
  assert.deepEqual(world.attempt(original), priorAttempt);
  assert.deepEqual(world.observation(original),priorObservation);
  assert.deepEqual(after.latestGateReceipts['integration:focused:' + original + ':0'],world.receipt);
  assert.deepEqual(after.activeGates,{});
  assert.equal(ctx.status().phases[ctx.phase].changes.C2.tasks.T2.status,'pending');
  assert.equal(after.membershipSha256,world.membershipSha256);
  assert.deepEqual(world.disposition().binding,world.binding);
  const correctedReceipts = world.attempt(corrected).commands.map((command,i) => {
    const r = after.latestGateReceipts['integration:focused:' + corrected + ':' + i];
    assert.equal(r.gateId,command.gateId);
    assert.equal(r.outcome,'passed');
    return r.gateId;
  });
  assert.equal(correctedReceipts.length,3);
  assert.equal(audit.filter(e => e.kind.type === 'focused_validation_recovered').length,1);
  for (const gateId of [failedGateId,...correctedReceipts]) {
    assert.equal(audit.filter(e => e.kind.type === 'gate_started' && e.kind.payload.gate.id === gateId).length,1);
    assert.equal(audit.filter(e => e.kind.type === 'focused_validation_finished' && e.kind.payload.receipt.gateId === gateId).length,1);
  }
  const report = {status:'PASS', miniVersion:json(path.join(pack,'.claude-plugin/plugin.json')).version,
    nativeVersion:version, nativeSource:revision, nativeSha256:suite.hash(fs.readFileSync(binary)),
    adapterSha256:suite.hash(fs.readFileSync(path.join(scripts,'kbd-item-run.mjs'))),
    original, corrected, failedGateId, correctedReceipts, advertisedAction:action,
    membershipSha256:after.membershipSha256, originalObservation:priorObservation.entry.status,
    originalPhysicalStarts:0, correctedPhysicalStarts:operations.map(row => row.operation), replayPhysicalStarts:0,
    recoveryEvents:1, retainedOriginalReceipt:true, siblingTask:'pending', refusals:['wrong owner','duplicate recovery','wrong predecessor','replay']};
  fs.writeFileSync(output, JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(report));
} finally {
  if (suite) await suite.cleanup();
  fs.rmSync(scratch,{recursive:true,force:true});
}
