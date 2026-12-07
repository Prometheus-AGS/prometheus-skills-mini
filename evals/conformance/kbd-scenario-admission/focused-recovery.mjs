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
  const oracleNames = ['recovery.feature','recovery.steps.mjs'];
  const inputs = Object.fromEntries(oracleNames.map(name => [name,
    fs.readFileSync(new URL('recovery-oracle/' + name, import.meta.url),'utf8')]));
  const make = suite.make;
  suite.make = id => {
    const ctx = make(id);
    const file = path.join(ctx.phaseDir,'adopted-contract.json');
    const adopt = (contract, args = []) => {
      fs.writeFileSync(file,JSON.stringify(contract));
      return suite.success(ctx.command(node,[path.join(scripts,'kbd-contract-adopt.mjs'),file,...args]),'Mini contract adoption');
    };
    for (const [name, bytes] of Object.entries(inputs)) fs.writeFileSync(path.join(ctx.project,name),bytes);
    const originalScenario = ctx.scenario;
    ctx.scenario = (id,owner,control) => {
      const scenario = originalScenario(id,owner,control);
      if (id !== 'RECOVERY-001') return scenario;
      return {...scenario, oracleFiles:{features:{'recovery.feature':suite.hash(inputs['recovery.feature'])},
        steps:{'recovery.steps.mjs':suite.hash(inputs['recovery.steps.mjs'])}},
        oracle:{expectedTruthSource:'The frozen physical-start order in recovery.feature.', comparator:'output-regex',
          observation:'^ACCEPT ordered physical starts$'},
        negativeControl:{commandRef:control,input:'Reverse the observed case and prerequisite starts.',
          expectedRejection:'^REJECT reversed physical starts$',exitCode:0}};
    };
    // Bind the independent checker while the original owner task is still pending.
    // The pinned helper registers its sibling and starts work before calling adopt.
    const focus = ctx.scenario('RECOVERY-001','C1/T1','control');
    const commands = [['prepare','run'],['case','scenario'],['control','negativeControl']].map(([id,kind]) =>
      ({id,kind,argv:[path.basename(node),id === 'prepare' ? 'runner.mjs' : 'recovery.steps.mjs',id],scenarioIds:[focus.id]}));
    adopt(ctx.contract({scenarios:[focus],commands}));
    ctx.adopt = contract => {
      fs.writeFileSync(file,JSON.stringify(contract));
      const previous = ctx.json(['phase','disposition','--id',ctx.phase,'--json']).binding;
      const template = suite.success(ctx.command(node,[path.join(scripts,'kbd-scope-authority-template.mjs'),
        'amend-contract','--phase',ctx.phase,'--contract',path.relative(ctx.project,file),'--approver',suite.operator,
        '--reason','Add the registered sibling without changing the frozen recovery oracle.']),'template fixture amendment');
      const signed = ctx.sign(JSON.parse(template),'recover-contract');
      return adopt(contract,['--supersedes',previous.adoptionDecisionId,'--amendment',signed.authorization,'--signature',signed.signature]);
    };
    return ctx;
  };
  const world = await recoveryWorld(suite,'mini-recovery',{setupInputs:inputs,behaviorEntry:'recovery.steps.mjs'});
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
  world.record(corrected,'PASS','Each corrected command launched once in order; the same oracle rejected the reversed start sequence.');
  const correctedObservation = world.observation(corrected);
  assert.equal(correctedObservation.entry.status,'PASS');
  assert.equal(correctedObservation.controlResult.matches,true);
  assert.equal(correctedObservation.controlResult.gateId,world.attempt(corrected).commands[2].gateId);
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
    correctedObservation:correctedObservation.entry.status, controlComparison:correctedObservation.controlResult,
    originalPhysicalStarts:0, correctedPhysicalStarts:operations.map(row => row.operation), replayPhysicalStarts:0,
    recoveryEvents:1, retainedOriginalReceipt:true, siblingTask:'pending', refusals:['wrong owner','duplicate recovery','wrong predecessor','replay']};
  fs.writeFileSync(output, JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(report));
} finally {
  if (suite) await suite.cleanup();
  fs.rmSync(scratch,{recursive:true,force:true});
}
