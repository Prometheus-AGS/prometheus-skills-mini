#!/usr/bin/env node
// Qualify KBD scenario admission by observing archived UAR behavior records
// in a fresh signed project. All KBD writes target a disposable HOME and root.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: Object.fromEntries(
  ['pack', 'binary', 'inputs', 'output', 'full-source', 'fixture-manifest'].map(k => [k, { type: 'string' }])) });
for (const key of ['pack', 'binary', 'inputs', 'output', 'full-source', 'fixture-manifest']) {
  assert.ok(path.isAbsolute(values[key] ?? ''), 'supply absolute --' + key);
}
const sha = data => createHash('sha256').update(data).digest('hex');
const fileSha = file => sha(fs.readFileSync(file));
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data) + '\n', { mode: 0o600 });
const binary = fs.realpathSync(values.binary);
const installedSha = fileSha(binary);
const pack = fs.realpathSync(values.pack);
const inputs = fs.realpathSync(values.inputs);
const source = fs.realpathSync(values['full-source']);
const fullFixture = name => pathToFileURL(path.join(source, 'scripts/tests/lib', name));
const { proofSuite } = await import(fullFixture('kbd-validation-proof-fixture.mjs'));
const { canonical } = await import(fullFixture('kbd-phase-closure-adapter.mjs'));
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kbd-uar-admission-')));
const suite = proofSuite({ root: source, binary, scratch });
const startTime = Date.now();
const fixture = json(values['fixture-manifest']);
const verify = fixture.verifyId, chat = fixture.chatId;
assert.ok(verify && chat && verify !== chat);
for (const name of [fixture.specPath, fixture.summaryPath, ...fixture.verifyInputs, ...fixture.chatInputs]) {
  assert.ok(Object.hasOwn(fixture.fixtureSha256, name), 'contract input must have a pinned digest');
}
const repairUid = 65534;
const scripts = path.join(pack, 'scripts');
const manifestFile = path.join(scratch, 'fixture-manifest.json');

function copyInputs(ctx) {
  const historical = path.join(ctx.project, 'historical');
  fs.mkdirSync(historical, { mode: 0o700 });
  const manifest = fixture;
  write(manifestFile, manifest);
  for (const [name, digest] of Object.entries(manifest.fixtureSha256)) {
    assert.ok(name.split('/').every(part => part && part !== '..' && part !== '.'));
    const original = path.join(inputs, name), destination = path.join(historical, name);
    assert.equal(fs.realpathSync(original), original);
    assert.match(digest, /^[0-9a-f]{64}$/);
    assert.equal(fileSha(original), digest, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.copyFileSync(original, destination, fs.constants.COPYFILE_EXCL);
    assert.equal(fileSha(destination), digest, 'copied ' + name);
  }
  fs.copyFileSync(manifestFile, path.join(historical, 'fixture-manifest.json'));
  fs.cpSync(path.join(historical, 'openspec'), path.join(ctx.project, 'openspec'), { recursive: true, errorOnExist: true, force: false });
  const checker = path.join(ctx.project, 'checker.mjs');
  assert.equal(path.basename(fixture.checkerPath), fixture.checkerPath);
  const checkerSource = path.join(path.dirname(values['fixture-manifest']), fixture.checkerPath);
  fs.copyFileSync(checkerSource, checker, fs.constants.COPYFILE_EXCL);
  assert.equal(fileSha(checker), fixture.checkerSha256, 'private fixture checker digest');
  const interpreter = path.join(ctx.project, 'checker-node');
  fs.copyFileSync(fs.realpathSync(process.execPath), interpreter);
  fs.chmodSync(interpreter, 0o500);
  write(path.join(ctx.project, 'environment.json'), {
    platform: process.platform, arch: process.arch, nodeVersion: process.version,
    installedSha, interpreterSha: fileSha(interpreter), fixtureManifestSha: fileSha(manifestFile),
  });
  return { manifest, checker, interpreter };
}

function makeContract(ctx, prepared) {
  const dependencies = files => ['historical/fixture-manifest.json', ...files.map(file => 'historical/' + file)];
  const ids = [
    [verify, 'verify', 'C1/T1', 100, dependencies(fixture.verifyInputs)],
    [chat, 'chat', 'C2/T2', 50, dependencies(fixture.chatInputs)],
  ];
  const commands = [], scenarios = [], policies = {};
  for (const [id, op, owner, priority, dependencies] of ids) {
    const control = op + '-control';
    const scenario = ctx.scenario(id, owner, control);
    scenario.sourceRequirement = 'openspec:' + fixture.specPath;
    scenario.oracle.observation = id === verify ? 'The complete model and adopted output cap are accepted and saved in Settings.' : 'The saved client turn completed on the adopted route with tools denied.';
    scenario.negativeControl.expectedRejection = id === verify ? 'The same peer rejects the shortened model ID.' : 'The same saved conversation rejects a different client turn.';
    scenarios.push(scenario);
    for (const kind of ['scenario', 'negativeControl']) {
      const ref = kind === 'scenario' ? op : control;
      const argv = [prepared.interpreter, 'checker.mjs', ref];
      if (ref === 'chat-control') argv.push('b4');
      commands.push({ id: ref, argv, kind, scenarioIds: [id] });
    }
    policies[id] = {
      startingCondition: 'Compare immutable records of UAR ' + id + ' from the qualified historical revision.',
      checker: { commandRef: op, executableSha256: fileSha(prepared.interpreter), version: '1',
        harnessKeyId: json(ctx.env.PROMETHEUS_DEVICE_KEY_FILE).keyId, repairUid,
        runtimeInputs: { 'checker.mjs': fileSha(prepared.checker) } },
      predicate: { pointer: '/ok', equals: true }, controlCommandRef: control,
      controlPredicate: { pointer: id === chat ? '/negativeRejected' : '/ok', equals: true },
      dependencies, environmentPath: 'environment.json', repairPath: owner, priority,
    };
  }
  const contract = ctx.contract({ scenarios, commands });
  contract.scenarioAdmission = { version: 1, scenarios: policies };
  return contract;
}

function terminalEvents(ctx) {
  return ctx.audit().filter(e => e.kind.type === 'phase_disposition_recorded' &&
    e.kind.payload.phase_id === ctx.phase && e.kind.payload.closure?.disposition === 'pass');
}

function starts(ctx) {
  const log = path.join(ctx.project, 'process-starts.jsonl');
  return fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
}

function signedReceipt(ctx, gateId) {
  const rows = ctx.audit().filter(e => e.kind.type === 'observed_validation_finished' &&
    e.kind.payload.receipt?.gateId === gateId);
  assert.equal(rows.length, 1, 'one immutable signed settlement for ' + gateId);
  const [row] = rows;
  assert.ok(row.signature && row.signerKeyId && row.integrityHash && row.eventId);
  return { gateId, signedEvent: row, eventId: row.eventId, signerKeyId: row.signerKeyId,
    signedEventIntegritySha256: row.integrityHash, signedEventSha256: sha(canonical(row)),
    receiptSha256: sha(canonical(row.kind.payload.receipt)),
    observationSha256: sha(Buffer.from(row.kind.payload.capture.stdout)),
    observation: JSON.parse(Buffer.from(row.kind.payload.capture.stdout).toString('utf8')) };
}

async function qualify() {
  const ctx = suite.make('qualify');
  ctx.env.PATH = [path.dirname(binary),path.dirname(fs.realpathSync(process.execPath)), '/usr/bin', '/bin'].join(path.delimiter);
  ctx.env.PROMETHEUS_PACK_ROOT = pack;
  fs.chmodSync(ctx.project, 0o700);
  const prepared = copyInputs(ctx);
  const call = (command, args) => suite.success(ctx.command(command, args), path.basename(command) + ' ' + args.join(' '));
  const packNode = (script, args) => call(suite.node, [path.join(scripts, script), '--project', ctx.project, ...args]);
  const item = (op, id, ...args) => call(suite.node, [path.join(scripts, 'kbd-item-run.mjs'),
    op, '--project', ctx.project, '--phase', ctx.phase, '--item', id, ...args]);
  const auth = args => packNode('kbd-boundary-authorize.mjs', ['--phase', ctx.phase, '--authorizer', suite.operator, ...args]);
  const ready = () => ctx.json(['phase', 'readiness', '--id', ctx.phase, '--json']);
  const binding = () => ctx.json(['phase', 'disposition', '--id', ctx.phase, '--json']).binding;
  const transition = (kind, id, status, change) => ctx.json([kind, 'transition', '--command-id',
    kind + '-' + id + '-' + status, '--phase', ctx.phase, '--id', id, '--status', status,
    ...(change ? ['--change', change] : [])]);
  const meters = { noProgress: 0, timeMinutes: 1, toolCalls: 10, repairAttempts: 1 };
  assert.equal(path.basename(binary), 'prometheus', 'the installed PATH must select the candidate');
  ctx.json(['change', 'register', '--command-id','second-change','--phase',ctx.phase,'--id','C2','--title','Chat comparison','--sequence','2']);
  ctx.json(['task','register','--command-id','second-task','--phase',ctx.phase,'--change','C2','--id','T2','--title','Check chat turn']);
  transition('change','C1','in-progress');
  transition('task','T1','in-progress','C1');
  transition('task','T1','complete','C1');
  transition('change','C2','in-progress');
  transition('task','T2','in-progress','C2');
  transition('task','T2','complete','C2');
  const contract = makeContract(ctx, prepared);
  contract.status.implementationComplete = contract.closure.implementationComplete = true;
  const contractFile = path.join(ctx.phaseDir, 'adopted-contract.json');
  write(contractFile,contract);
  call(suite.node,[path.join(scripts,'kbd-contract-adopt.mjs'),contractFile]);
  const inspect = ctx.inspect();
  ctx.json(['validation','freeze','--membership-sha256',inspect.membershipSha256,'--reason','Keep the two adopted offline comparisons fixed.']);
  const inventory = () => Object.values(ctx.status().phases).flatMap(p =>
    Object.values(p.changes).flatMap(c => Object.keys(c.tasks).map(id => [p.id,c.id,id]))).sort();
  const beforeInventory = inventory();
  assert.equal(binding().scenarioAdmission.version,1);
  auth(['--boundary','B4']);
  assert.equal(ready().selectedId,verify);
  item('run',verify);
  const initialGate=scope=>ctx.audit().find(e=>e.kind.type==='observed_validation_finished' && e.kind.payload.receipt.scope==='scenario:'+verify+':'+scope)?.kind.payload.receipt.gateId;
  const aGate=initialGate('verify');
  const aOriginal = signedReceipt(ctx, aGate);
  assert.equal(aOriginal.observation.ok,true);
  const expected = prepared.manifest.expected;
  assert.equal(aOriginal.observation.wireModel, expected.acceptedModel);
  assert.equal(aOriginal.observation.wireCap, expected.maxTokens);
  assert.equal(aOriginal.observation.wireAccepted, true);
  assert.equal(aOriginal.observation.verifiedSettingsModel, expected.acceptedModel);
  const verifyControl = signedReceipt(ctx, initialGate('verify-control'));
  assert.equal(verifyControl.observation.httpStatus, expected.shortenedStatus);
  assert.equal(verifyControl.observation.shortenedModel, expected.rejectShortenedModel);
  assert.equal(verifyControl.observation.samePeer, true);
  const aReadiness = JSON.parse(item('record',verify,'--receipt',aGate));
  assert.equal(aReadiness.acceptedReceipts[verify],aGate);

  assert.equal(ready().selectedId,chat);
  item('run',chat);
  const auditB4 = ctx.audit();
  const finished = scope => auditB4.find(e=>e.kind.type==='observed_validation_finished' &&
    e.kind.payload.receipt.scope === 'scenario:'+chat+':'+scope)?.kind.payload.receipt.gateId;
  const bGate = finished('chat'), badGate = finished('chat-control');
  const chatOriginal = signedReceipt(ctx,bGate);
  const failedControl = signedReceipt(ctx,badGate);
  assert.equal(chatOriginal.observation.ok,true);
  assert.equal(failedControl.observation.ok,false);
  assert.equal(chatOriginal.observation.runId,expected.runId);
  assert.equal(chatOriginal.observation.threadId,expected.sameSavedConversation);
  assert.equal(chatOriginal.observation.clientTurnId,expected.acceptedTurn);
  assert.deepEqual(chatOriginal.observation.route,expected.acceptedRoute);
  assert.equal(chatOriginal.observation.reply,expected.reply);
  assert.equal(chatOriginal.observation.noTools,true);
  assert.equal(failedControl.observation.negativeRejected,false);
  const startsBefore = starts(ctx);
  assert.deepEqual(startsBefore.map(x=>x.operation),['verify','verify-control','chat','chat-control']);
  const historicalResult = json(path.join(ctx.project,'historical',fixture.summaryPath))
    .scenarios.find(row=>row.id===chat);
  assert.equal(historicalResult.status,'PASS');
  const historicalSummary = historicalResult.status + ': ' + historicalResult.observed;
  const b4View = JSON.parse(item('record',chat,'--receipt',bGate,'--summary',historicalSummary));
  const conflictingProse = JSON.parse(item('record',chat,'--receipt',bGate,'--summary','reviewed and approved'));
  const direct = ctx.json(['evidence','admit','--phase',ctx.phase,'--scenario',chat,'--receipt',bGate,
    '--expected-revision',String(b4View.revision),'--summary','All behaviors are done.']);
  const normalized = v=>({blockers:v.blockers,selectedId:v.selectedId,gateReasons:v.gateReasons,next:v.nextAction,accepted:v.acceptedReceipts,ids:v.unresolvedIds});
  assert.deepEqual(normalized(conflictingProse),normalized(b4View));
  assert.deepEqual(normalized(direct),normalized(b4View));
  assert.deepEqual(b4View.unresolvedIds,[chat]);
  assert.equal(b4View.blockers[0].checkerReceipt,bGate);
  assert.equal(b4View.blockers[0].reasonCode,'control-failed');
  assert.match(b4View.blockers[0].requiredEvidence,/negativeRejected/);
  assert.deepEqual(starts(ctx),startsBefore);
  const refused=ctx.command(suite.node,[path.join(scripts,'kbd-phase-close-eval.mjs'),'--phase',ctx.phase]);
  assert.equal(refused.status,8,refused.stderr);
  assert.deepEqual(JSON.parse(refused.stdout).unresolvedIds,[chat]);
  const b4TerminalEvents=terminalEvents(ctx).length;
  assert.equal(b4TerminalEvents,0);

  const amended=structuredClone(contract);
  amended.boundaryPacket.commands.find(c=>c.id==='chat-control').argv.splice(-1,1,'b5');
  const prior=binding(), repairFile=path.join(ctx.phaseDir,'control-repair.json');
  write(repairFile,amended);
  const reason='Validation repair '+chat+' after gate '+badGate;
  const draft=JSON.parse(call(suite.node,[path.join(scripts,'kbd-scope-authority-template.mjs'),'amend-contract',
    '--phase',ctx.phase,'--contract',path.relative(ctx.project,repairFile),'--reason',reason,'--approver',suite.operator]));
  const amendment=ctx.sign(draft,'chat-control-repair');
  call(suite.node,[path.join(scripts,'kbd-contract-adopt.mjs'),repairFile,'--supersedes',prior.adoptionDecisionId,
    '--amendment',amendment.authorization,'--signature',amendment.signature]);
  auth(['--boundary','B5','--item',chat,'--reason',reason]);
  const budgetFile=path.join(ctx.phaseDir,'qualify-budget.json');
  write(budgetFile,{phase:ctx.phase,runId:inspect.runId,projectId:inspect.projectId,contractDigest:binding().contractDigest,
    budgetConsumption:{source:'Disposable qualification packet accounting',values:Object.fromEntries(
      Object.entries(meters).map(([k,value])=>[k,{class:'estimate',value}]))}});
  const beforeRepair=ready();
  assert.equal(beforeRepair.selectedId,chat);
  item('run',chat,'--budget-file',budgetFile);
  const terminal=ready();
  assert.equal(terminal.terminal?.disposition,'pass');
  assert.equal(terminal.nextAction,'terminal');
  assert.deepEqual(terminal.unresolvedIds,[]);
  assert.equal(terminal.acceptedReceipts[verify],aGate);
  assert.equal(terminal.acceptedReceipts[chat],bGate);
  assert.deepEqual(signedReceipt(ctx,aGate),aOriginal);
  assert.deepEqual(signedReceipt(ctx,bGate),chatOriginal);
  const afterInventory=inventory();
  assert.deepEqual(afterInventory,beforeInventory);
  assert.equal(ctx.inspect().membershipSha256,inspect.membershipSha256);
  const operations=starts(ctx);
  assert.deepEqual(operations.map(o=>o.operation),['verify','verify-control','chat','chat-control','chat-control']);
  assert.deepEqual(operations.slice(3).map(o=>o.boundary),['b4','b5']);
  const after=ctx.audit();
  const repairGate=after.find(e=>e.kind.type==='frozen_repair_gate_started' &&
    e.kind.payload.gate.scope==='scenario:'+chat+':chat-control')?.kind.payload.gate.id;
  const correctedControl=signedReceipt(ctx,repairGate);
  assert.equal(correctedControl.observation.ok,true);
  assert.equal(correctedControl.observation.sameConversation,true);
  assert.equal(correctedControl.observation.rejectedClientTurnId,expected.rejectedTurn);
  assert.equal(correctedControl.observation.observedClientTurnId,expected.acceptedTurn);
  assert.equal(correctedControl.observation.negativeRejected,true);
  assert.notEqual(badGate,repairGate);
  const signedStarts = [aOriginal, verifyControl, chatOriginal, failedControl, correctedControl];
  assert.deepEqual(signedStarts.map(receipt=>receipt.observation.operation),operations.map(start=>start.operation));
  assert.equal(new Set(signedStarts.map(receipt=>receipt.gateId)).size, operations.length);
  const replay=JSON.parse(call(suite.node,[path.join(scripts,'kbd-phase-close-eval.mjs'),'--phase',ctx.phase,'--expected-revision',String(terminal.revision)]));
  assert.equal(replay.duplicate,true,'installed close replay');
  assert.deepEqual(ctx.audit(),after);
  const events=terminalEvents(ctx);
  assert.equal(events.length,1);
  assert.equal(fileSha(binary),installedSha);
  for (const [file, expectedHash] of Object.entries(prepared.manifest.fixtureSha256)) assert.equal(fileSha(path.join(inputs,file)),expectedHash);
  return {schema:'kbd.uar-offline-admission/v1',status:'PASS',fixtureCandidate:prepared.manifest.uarCandidate,
    packVersion:json(path.join(pack,'.claude-plugin/plugin.json')).version, fixtureFiles:prepared.manifest.fixtureSha256, candidateSha256:installedSha,fixtureManifestSha256:fileSha(manifestFile),newPhase:ctx.phase,projectId:inspect.projectId,
    advisoryInputs:[historicalSummary,'reviewed and approved'],signedVerifyReceipt:aOriginal,verifyControl,signedChatPositiveReceipt:chatOriginal,failedControl,correctedControl,
    afterB4:normalized(b4View),beforeRepair:normalized(beforeRepair),afterB5:normalized(terminal),
    externalStarts:operations,actualVerifyDispatches:operations.filter(o=>o.operation==='verify').length,
    verifyRedispatches:operations.filter(o=>o.operation==='verify').length-1,actualChatPositiveDispatches:operations.filter(o=>o.operation==='chat').length,
    b5Commands:operations.slice(startsBefore.length),frozenInventory:beforeInventory,
    membershipSha256:inspect.membershipSha256,inventoryAdditions:afterInventory.length-beforeInventory.length,b4TerminalEvents,
    terminalEventCount:events.length,signedTerminalEvent:events[0],terminalEventId:events[0].eventId,closureKey:terminal.terminal.closureKey,
    repeatedRefusals:[conflictingProse.blockers[0].reasonCode,direct.blockers[0].reasonCode],
    elapsedMilliseconds:Date.now()-startTime};
}

assert.ok(!fs.existsSync(values.output),'refusing to overwrite an existing qualification report');
let complete = false;
try {
  const report=await qualify();
  fs.writeFileSync(values.output, JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({status: report.status, candidateSha256: installedSha, privateReportSha256: fileSha(values.output), dispatches: report.externalStarts.length, terminalEvents: report.terminalEventCount}));
  complete = true;
} catch (error) {
  const failure = { schema: 'kbd.uar-offline-admission/v1', status: 'FAIL', candidateSha256: installedSha,
    error: error.message, retainedScratch: scratch, elapsedMilliseconds: Date.now()-startTime };
  fs.writeFileSync(values.output, JSON.stringify(failure,null,2)+'\n',{flag:'wx',mode:0o600});
  console.error('Private signed qualification retained at ' + scratch);
  throw error;
} finally {
  await suite.cleanup();
  if (complete) fs.rmSync(scratch,{recursive:true,force:false});
}
