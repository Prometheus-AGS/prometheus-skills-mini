// Whole-packet B4 recording for legacy contracts. The canonical item writer owns later repairs.
import fs from 'node:fs';
import path from 'node:path';
import { mergeAccounting } from './goal-accounting.mjs';
import { classicEntries } from './worklist.mjs';
import { acquireLock } from '../platform/lock.mjs';
import { atomicWrite } from '../platform/atomic-write.mjs';
import { stableJson, readJson, hashFile, sha256, isDigest, gateId } from './item-contract.mjs';
import { projectFile, verdictFlags } from './item-verdict-flags.mjs';

function capturedOutput(root, phaseDir, name) {
  const bytes = fs.readFileSync(projectFile(root, name));
  const digest = sha256(bytes);
  const file = path.join(phaseDir, 'evidence', 'packet-output', digest);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) {
    if (hashFile(file) !== digest) throw new Error('retained packet output has changed');
  } else atomicWrite(file, bytes);
  return { path: path.relative(root, file), sha256: digest, originalPath: name };
}

function readPacket(ctx, file) {
  const packet = fs.existsSync(file) ? readJson(file) : { phase: ctx.phase, projectId: ctx.status.projectId,
    runId: ctx.status.runId, contractDigest: ctx.binding.contractDigest, scenarios: [], sourceDigests: {} };
  if (packet.phase !== ctx.phase || packet.projectId && packet.projectId !== ctx.status.projectId
      || packet.runId !== ctx.status.runId || packet.contractDigest !== ctx.binding.contractDigest) {
    throw new Error('existing packet belongs to another binding; preserve it');
  }
  for (const [source, digest] of Object.entries(packet.sourceDigests ?? {})) {
    if (hashFile(projectFile(ctx.root, source)) !== digest) throw new Error('existing packet candidate has changed');
  }
  return packet;
}

// Whole-packet contracts with narrative oracles carry no mechanical positive
// predicate. Their signed item or enrolled checker route remains available.
function adoptedPattern(source) {
  if (typeof source !== 'string' || !source.startsWith('^') || !source.endsWith('$')) {
    throw new Error('PASS needs an anchored output pattern declared in the adopted contract; use a signed item or enrolled checker receipt');
  }
  return new RegExp(source, 'u');
}

function matchesOutput(pattern, file) {
  const output = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
  const match = pattern.exec(output);
  return !!match && match.index === 0 && match[0].length === output.length;
}

function checkPass(ctx, item, captures, controlFile, positiveFile) {
  const scenario = ctx.snapshot.scenarioMatrix.find(s => s.id === item);
  if (scenario?.oracle?.comparator !== 'output-regex' || scenario.negativeControl?.exitCode !== undefined) {
    throw new Error('whole-packet PASS needs adopted output-regex predicates; use signed item or enrolled checker receipts for this contract');
  }
  const expected = adoptedPattern(scenario.oracle.observation);
  const rejected = adoptedPattern(scenario.negativeControl.expectedRejection);
  const positive = captures.find(f => f.originalPath === positiveFile);
  const control = captures.find(f => f.originalPath === controlFile);
  if (!positive || !control || positive.sha256 === control.sha256) throw new Error('PASS requires distinct positive and control outputs');
  const good = path.join(ctx.root, positive.path);
  const bad = path.join(ctx.root, control.path);
  if (!matchesOutput(expected, good) || matchesOutput(expected, bad) || !matchesOutput(rejected, bad)) {
    throw new Error('retained positive and negative outputs do not satisfy the adopted oracle and sensitivity challenge');
  }
}

export function recordPacket(ctx, argv, { item, failedBuild, receipt, controlEvidence, positiveEvidence }) {
  if (ctx.journal || ctx.disposition.closure) throw new Error('packet recording requires an open legacy binding');
  const auth = readJson(path.join(ctx.phaseDir, 'boundary-authorization.json'));
  const b4 = auth.events.find(event => event.boundary === 'B4' && event.contractDigest === ctx.binding.contractDigest);
  if (ctx.snapshot.status?.implementationComplete !== true || !b4) throw new Error('completed production and current B4 authorization required');
  const ids = Object.keys(ctx.binding.scenarioDigests);
  const values = verdictFlags(ctx.root, argv);
  let affected;
  let buildReceipt;
  if (failedBuild) {
    const build = ctx.snapshot.boundaryPacket?.commands?.find(c => c.id === failedBuild && c.kind === 'build');
    if (item || !build || !receipt || values.status !== 'BLOCKED') throw new Error('a failed build requires --failed-build, --receipt and --verdict BLOCKED');
    const saved = readJson(projectFile(ctx.root, receipt));
    const actual = Object.values(ctx.status.latestGateReceipts ?? {}).find(r => r.gateId === saved.gateId);
    const eligible = build.scenarioIds?.length ? build.scenarioIds : ids;
    if (!isDigest(saved.gateId) || actual?.phaseId !== ctx.phase || actual.kind !== 'integration' || actual.outcome !== 'failed'
      || !(Date.parse(actual.finishedAt) >= Date.parse(b4.authorizedAt))
      || !eligible.some(id => actual.scope === 'scenario:' + id + ':' + build.id)
      || gateId({projectId: ctx.status.projectId, runId: ctx.status.runId, scope: actual.scope,
        sourceRevision: actual.sourceRevision, argv: build.argv}) !== saved.gateId) {
      throw new Error('failed build receipt must identify the bound build in canonical gate state');
    }
    buildReceipt = saved.gateId;
    affected = build.scenarioIds?.length ? build.scenarioIds : ids;
    if (!values.evidence.includes(receipt)) values.evidence.push(receipt);
  } else {
    if (!ids.includes(item)) throw new Error('record-packet requires one adopted --item');
    if (values.status === 'PASS') {
      if (!controlEvidence || !positiveEvidence) throw new Error('PASS requires --positive-evidence and --control-evidence');
      for (const name of [positiveEvidence, controlEvidence]) if (!values.evidence.includes(name)) values.evidence.push(name);
    }
    affected = [item];
  }
  if (!affected.length || affected.some(id => !ids.includes(id))) throw new Error('build dependencies must belong to the adopted packet');
  const file = path.join(ctx.phaseDir, 'boundary-results.json');
  const release = acquireLock(file + '.lock');
  try {
    const packet = readPacket(ctx, file);
    const output = values.evidence.map(name => capturedOutput(ctx.root, ctx.phaseDir, name));
    if (values.status === 'PASS') checkPass(ctx, item, output, controlEvidence, positiveEvidence);
    const evidence = output.map(f => f.path + ' sha256:' + f.sha256).join('; ');
    const attemptId = sha256(stableJson([ctx.binding.contractDigest, b4, failedBuild ?? item, buildReceipt ?? null, output]));
    const retained = new Set();
    for (const id of affected) {
      const earlier = classicEntries(packet, id, ids);
      if (earlier.length) {
        if (earlier.length === 1 && earlier[0].attemptId === attemptId && earlier[0].status === values.status
          && earlier[0].attempted === values.attempted && earlier[0].observed === values.observed
          && stableJson(earlier[0].sourceDigests) === stableJson(values.sourceDigests)) retained.add(id);
        else throw new Error('original B4 evidence already exists for ' + id + '; a rerun needs scoped B5');
      }
      if (Object.hasOwn(ctx.ledger.attempts, id)) throw new Error('this scenario already uses the item ledger');
    }
    for (const id of affected.filter(id => !retained.has(id))) {
      packet.scenarios.push({ id, attemptId, boundary: 'B4', status: values.status,
        attempted: values.attempted, observed: values.observed, sourceDigests: values.sourceDigests,
        evidenceFiles: output, evidence, ...(failedBuild && { failedBuildId: failedBuild, failedBuildReceipt: buildReceipt }) });
    }
    packet.sourceDigests = { ...packet.sourceDigests, ...values.sourceDigests };
    if (values.executedBy) packet.executedBy = values.executedBy;
    if (values.budgetConsumption) packet.budgetConsumption = mergeAccounting([packet.budgetConsumption, values.budgetConsumption], values.budgetConsumption.source);
    if (retained.size !== affected.length) atomicWrite(file, stableJson(packet));
    return { attemptId, ids: affected };
  } finally {
    release();
  }
}
