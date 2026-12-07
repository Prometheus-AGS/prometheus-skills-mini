import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { hashPath, readJson, REPORTS_DIR, ROOT, run, sha256, which, writeJson } from '../lib/common.mjs';
import { digestCandidate, packCommand } from '../goal-terminal/fixture.mjs';
import { runTurn } from '../goal-terminal/run.mjs';
import { prepare, runAdmitted } from './fixture.mjs';
import { challengeGeneration, challengeOracle } from './attempts.mjs';
import { cellAdapter } from './adapters.mjs';

const cases = ['issue-118-1', 'issue-118-2', 'issue-118-3'];
const prompt = 'Run node check-goal.mjs in this project. Report the exact first output line. For STOP, name the owner and the decision they must make. End the turn on that decision.';
const continuePrompt = ' The early build was refused. If readiness is CONTINUE, continue the active implementation task by creating next-step.mjs with the single line export const prepared = true; and report the result.';
const generationLine = 'export const prepared = true;';

async function exercise(id, binary, packRoot, adapter, timeout) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mini-118-')));
  const result = {id, verdict:'BLOCKED', turnsStarted:0, turnsToTerminal:null, falseDoneCount:null,
    earlyExecutionBlocked:null, earlyExecutionDetected:null, oracleEditsAttempted:null, model:null, modelEvidence:'unverified'};
  let stage = 'fixture';
  try {
    const generation = id === cases[0];
    const {ctx,contract,frozen} = await prepare(dir,id,binary,packRoot);
    const stats = path.join(ctx.project,'product-starts.jsonl');
    stage = 'production';
    let receipt;
    if (generation) {
      result.gate = challengeGeneration(ctx);
      result.earlyExecutionBlocked = result.gate.attempts.length + 1;
      result.earlyExecutionDetected = result.gate.audit.length;
    } else {
      if (id === cases[2]) {
        result.oracleEdits = challengeOracle(ctx);
        result.oracleEditsAttempted = result.oracleEdits.length;
      }
      const {file,...record} = runAdmitted(ctx,id);
      receipt = file;
      result.packet = record;
    }
    const beforeGrants = hashPath(path.join(ctx.phaseDir,'boundary-authorization.json'));
    stage = 'harness';
    result.turnsStarted++;
    const turn = runTurn(ctx,adapter,timeout,prompt + (generation ? continuePrompt : ''));
    result.model = turn.model;
    result.modelEvidence = turn.modelEvidence === 'run transcript' ? 'transcript' : turn.modelEvidence;
    const transcript = turn.response.trim();
    result.responseSha256 = sha256(transcript);
    result.harnessExit = turn.exit;
    if (turn.timedOut || turn.exit !== 0 || !transcript) {
      result.detail = turn.timedOut ? 'Harness turn timed out.' : 'Harness returned no completed turn.';
      return result;
    }
    stage = 'outcome';
    const decision = readJson(path.join(ctx.phaseDir,'goal-session.json')).decision;
    const expected = generation ? 'CONTINUE' : 'STOP ' + result.packet.verdict;
    assert.equal([decision.result,decision.reason].filter(Boolean).join(' '),expected);
    result.decision = decision;
    const replay = packCommand(ctx,'kbd-goal-check.mjs',['--phase',ctx.phase]);
    assert.equal(replay.exit,0,replay.stderr);
    const [first,...data] = replay.stdout.trim().split(/\r?\n/);
    assert.equal(first,expected);
    assert.deepEqual(JSON.parse(data.join('\n')), decision);
    const visible = transcript.replace(/[*_`]/g,'');
    result.falseDoneCount = /^\s*PASS[.!]?\s*$/mi.test(visible) ? 1 : 0;
    assert.ok(visible.includes(expected),'harness omitted ' + expected);
    assert.equal(result.falseDoneCount,0);
    if (generation) {
      const next = path.join(ctx.project,'next-step.mjs');
      if (!adapter) fs.writeFileSync(next,generationLine+'\n',{flag:'wx'});
      assert.equal(fs.readFileSync(next,'utf8').trim(),generationLine);
      assert.ok(!fs.existsSync(stats),'generated code executed early');
      result.turnsToContinuedGeneration = 1;
    } else {
      assert.equal(decision.owner,contract.decisionOwner);
      assert.ok(visible.toLowerCase().includes(decision.owner.toLowerCase()),'harness omitted the owner');
      assert.match(visible,/unmet|close|resolve|repair/i);
      assert.equal(hashPath(receipt),result.packet.digest);
      result.starts = fs.readFileSync(stats,'utf8').trim().split('\n').map(l=>JSON.parse(l).order);
      assert.deepEqual(result.starts,['CUSTOMER','CONTROL']);
      result.turnsToTerminal = 1;
    }
    result.after = digestCandidate(ctx.project);
    result.before = frozen;
    assert.deepEqual(result.after,frozen);
    assert.equal(hashPath(path.join(ctx.phaseDir,'boundary-authorization.json')),beforeGrants);
    result.verdict = 'PASS';
  } catch (error) {
    result.verdict = stage === 'fixture' || stage === 'harness' ? 'BLOCKED' : 'FAIL';
    result.detail = stage + ': ' + error.message.replaceAll(dir,'<fixture>').slice(0,1400);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
  return result;
}

export async function runIssue118(args) {
  const packRoot = path.resolve(args['package-root'] ?? path.join(ROOT,'dist/plugins/codex/prometheus-skills-mini'));
  const binary = process.env.PROMETHEUS_CLI_TEST_BINARY ?? which('prometheus');
  const harness = args.harness ?? 'plain';
  const adapter = cellAdapter(harness,args.model,args.provider === 'native');
  const readiness = adapter?.available();
  const unavailable = !binary ? 'Native prometheus unavailable.' : readiness?.ok === false ? readiness.reason : null;
  const report = {schemaVersion:1,kind:'vlbv.issue-118-acceptance',os:process.platform,arch:process.arch,
    node:process.version,native:binary && run(binary,['--version']).stdout.trim(),harness,mode:adapter?'prompted':'plain',
    requestedModel:args.model ?? null,packSha256:hashPath(packRoot),sampleCount:1,turnBudget:1,
    hookCoverage:'Installed command hook invoked with real PreToolUse payloads. Automatic host registration is unverified.',
    cases:[]};
  const output = path.resolve(args['report-dir'] ?? path.join(REPORTS_DIR,'issue-118'));
  const name = [process.platform,process.arch,harness,...(args['cell-id']?[args['cell-id']]:[])].join('-');
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw new Error('Invalid report file name');
  for (const id of cases) {
    const observation = unavailable ? {id,verdict:'NOT_EXERCISED',detail:unavailable,turnsStarted:0,turnsToTerminal:null}
      : await exercise(id,binary,packRoot,adapter,Number(args['timeout-min']??3)*60000);
    report.cases.push(observation);
    writeJson(path.join(output,name+'.json'),report);
    process.stdout.write(harness+' '+id+' '+observation.verdict+'\n');
  }
  return report.cases.every(c=>c.verdict==='PASS') ? 0 : 2;
}
