// Run with Node 22.20+ from a built Mini checkout. Both arms use the same package
// bytes and oracle. Worker quota counts bounded local process invocations.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const cliPath = 'skills/agent-team-creator/scripts/cli.mjs';
const cli = path.join(root, 'dist/plugins/codex/prometheus-skills-mini', cliPath);
const platforms = ['claude', 'codex'];
const expected = createHash('sha256').update(fs.readFileSync(path.join(root, cliPath))).digest('hex');
const sandbox = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mini-roster-comparison-')));

const worker = `
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const outputs = [];
for (const id of process.argv.slice(1)) {
  const content = fs.readFileSync(path.join('inputs', id));
  const digest = crypto.createHash('sha256').update(content).digest('hex');
  fs.writeFileSync(path.join('reports', id), digest, {flag: 'wx'});
  outputs.push(id);
}
console.log(JSON.stringify(outputs));`;
const verifier = `
const assert = require('node:assert/strict'), fs = require('node:fs');
const [expected, ...ids] = process.argv.slice(1);
assert.deepEqual(fs.readdirSync('reports').sort(), ids);
for (const id of ids) assert.equal(fs.readFileSync('reports/' + id, 'utf8'), expected);
console.log(JSON.stringify(ids));`;

async function compare(specialists) {
  const project = path.join(sandbox, specialists ? 'two-writers' : 'one-writer');
  const host = path.join(project, 'host');
  for (const dir of ['inputs', 'reports', 'host']) fs.mkdirSync(path.join(project, dir), {recursive: true});
  for (const target of platforms) {
    fs.copyFileSync(path.join(root, 'dist/plugins', target, 'prometheus-skills-mini', cliPath), path.join(project, 'inputs', target));
  }
  const state = path.join(host, 'state.json');
  const policyPath = path.join(sandbox, 'policy.json');
  const env = { HOME: host, USERPROFILE: host, PATH: '', PROMETHEUS_TEAM_AUTHORITY: policyPath };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  const opts = {cwd: project, env, timeout: 30000};
  const read = () => JSON.parse(fs.readFileSync(state));
  let calls = 0;
  async function call(command, input) {
    const file = path.join(host, 'request-' + (++calls) + '.json');
    fs.writeFileSync(file, JSON.stringify({state, ...input}));
    const {stdout} = await run(process.execPath, [cli, command, '--input', file], opts);
    return JSON.parse(stdout);
  }
  const work = specialists ? [['builder', ['claude']], ['specialist', ['codex']]] : [['builder', platforms]];
  const seats = [...work, ['verifier', []]];
  const roles = seats.map(([id, targets]) => ({
    id, description: id, prompt: 'Check the shipped CLI digest.', skills: [],
    owns: targets.map(t => 'reports/' + t), inputs: ['packaged bytes'], outputs: ['checksum evidence'], dependsOn: [],
  }));
  const team = {schemaVersion: 1, id: 'dist-check', outcome: 'Verify both shipped team entry points', scope: 'project', harness: 'codex', roles};
  const budget = {contextTokens: 0, outputTokens: 0, reasoningTokens: 0, seconds: 30, retries: 0, quota: 1, costMicros: 0};
  const assignment = role => ({
    id: role.id, ceiling: budget, roles: [{id: role.id, checkpoints: ['plan'], brief: {
      id: role.id, owner: role.id, harness: 'codex', objective: team.outcome, question: 'Do the entry points match?',
      inputs: role.inputs, outputs: role.outputs, evidence: [], scope: role.owns, writeBoundaries: role.owns,
      allowedTools: ['read'], allowedEffects: role.owns.length ? ['local-output'] : [],
      dependsOn: role.id === 'verifier' ? work.map(([id]) => id) : [], stopCondition: 'Return checked IDs',
      budget, skills: [], requirements: {profile: 'checksum', capabilities: ['read'], localOnly: true, dataClass: 'fixture'},
    }}],
  });
  const route = {id: 'deterministic-fixture', modelRevision: 'no-model', local: true, authorized: true, entitled: true,
    invocable: true, harness: 'codex', override: true, capabilities: ['read'], dataClasses: ['fixture'], deploymentContext: 1,
    maxOutput: 1, worstCaseCostMicros: 0, worstCaseSeconds: 30, worstCaseQuota: 1, observations: []};
  fs.writeFileSync(policyPath, JSON.stringify({schemaVersion: 1, teamId: team.id, project, routes: [route], workers: [], skills: [], assignments: roles.map(assignment)}));
  const start = performance.now();
  await call('init', {team});
  if (specialists) {
    const receipt = await call('roster-apply', {checkpoint: 'plan', project, goal: team.outcome, intentId: 'qualify',
      expectedRevision: 0, expectedRosterRevision: 0, changes: roles.map(r => ({id: r.id, owner: r.id, action: 'add', reason: 'Independent output or verification'}))});
    assert.equal(receipt.reasonCode, 'plan-reconciled');
  } else {
    for (const role of roles) await call('task', {expectedRevision: read().revision, task: {action: 'add', id: role.id,
      title: role.description, owner: role.id, dependsOn: role.id === 'verifier' ? ['builder'] : []}});
  }
  async function transition(id, action, extra = {}) {
    const snapshot = read();
    const task = snapshot.tasks.find(item => item.id === id);
    return call(specialists && action === 'start' ? 'roster-start' : 'task', {expectedRevision: snapshot.revision,
      task: {id, action, owner: id, expectedTaskRevision: task.revision, ...(specialists ? {generation: 1} : {}), ...extra}});
  }
  for (const [id] of work) {
    await transition(id, 'start');
    assert.equal(read().tasks.find(task => task.id === id).status, 'running');
  }
  const writes = (await Promise.all(work.map(async ([, targets]) => {
    const permissions = targets.flatMap(t => ['--allow-fs-read=' + path.join(project, 'inputs', t), '--allow-fs-write=' + path.join(project, 'reports', t)]);
    const {stdout} = await run(process.execPath, ['--permission', ...permissions, '-e', worker, ...targets], opts);
    return JSON.parse(stdout);
  }))).flat();
  for (const [id, targets] of work) await transition(id, 'complete', {evidence: targets.map(t => 'reports/' + t)});
  await transition('verifier', 'start');
  assert.equal(read().tasks.find(task => task.id === 'verifier').status, 'running');
  const {stdout} = await run(process.execPath, ['--permission', '--allow-fs-read=' + path.join(project, 'reports'), '-e', verifier, expected, ...platforms], opts);
  const verified = JSON.parse(stdout);
  await transition('verifier', 'complete', {evidence: verified.map(t => 'reports/' + t)});
  const tasks = read().tasks;
  assert.ok(tasks.every(t => t.status === 'complete'));
  return {roles: roles.map(r => r.id), elapsedMs: Math.round(performance.now() - start), correctOutputs: verified.length,
    totalOutputs: platforms.length, prematurelyClosed: tasks.some(t => t.evidence.length === 0), localWorkerQuotaUsed: work.length + 1,
    localWorkerQuotaCeiling: 3, modelCalls: 0, operatorInterventions: 0, duplicateOutputs: writes.length - new Set(writes).size,
    missingHandoffOutputs: platforms.filter(t => !verified.includes(t)).length, cliCalls: calls};
}

try {
  console.log(JSON.stringify({runtime: process.version, artifactSha256: expected, baseline: await compare(false),
    staged: await compare(true)}, null, 2));
} finally {
  fs.rmSync(sandbox, {recursive: true, force: true});
}
