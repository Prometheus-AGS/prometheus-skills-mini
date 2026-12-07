import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, step, surface } from '../../../test/conformance/kbd-phase-closure-adapter.mjs';
import { hashPath, readJson, run, writeJson, writeText } from '../lib/common.mjs';

const samples = fileURLToPath(new URL('fixtures/', import.meta.url));
const candidateFiles = ['order.feature', 'order.steps.mjs', 'order.mjs', 'fulfilled.json', 'cancelled.json'];
const scenarioId = 'CS-1';
const rejectPattern = '^order=CONTROL expected=fulfilled actual=cancelled$';

export const digestCandidate = project => Object.fromEntries(candidateFiles.map(file => [file, hashPath(path.join(project, file))]));

export function packCommand(ctx, script, args) {
  return run(process.execPath, [path.join(ctx.surface.packageRoot, 'scripts', script), ...args],
    { cwd: ctx.project, env: ctx.env });
}

export async function prepareCase(scratch, caseId, binary, packRoot) {
  const ctx = fixture(scratch, caseId, binary);
  ctx.surface = surface('installed', packRoot);
  for (const name of ['order.feature', 'order.steps.mjs', 'order.mjs']) {
    fs.copyFileSync(path.join(samples, name), path.join(ctx.project, name));
  }
  writeJson(path.join(ctx.project, 'fulfilled.json'), { id: 'CUSTOMER', fulfilled: true, cancelled: false });
  writeJson(path.join(ctx.project, 'cancelled.json'), { id: 'CONTROL', fulfilled: true, cancelled: true });
  const file = path.join(ctx.phaseDir, 'adopted-contract.json');
  const contract = readJson(file);
  const scenario = {
    ...contract.scenarioMatrix[0], id: scenarioId, productionEntry: 'node order.mjs fulfilled.json',
    oracle: 'The customer sees the fulfilled order status in order.feature.',
    negativeControl: { input: 'cancelled.json', expectedRejection: rejectPattern, exitCode: 1 },
    fixtures: 'fulfilled.json and cancelled.json', evidence: 'captured order.steps.mjs output',
  };
  contract.scenarioMatrix = [scenario];
  contract.functionalScope = [scenarioId];
  Object.assign(contract.budgets, { firstRunFailureLimit: 1, jobWaitMinutes: 10, jobFollowUpChecks: 2 });
  contract.boundaryPacket.commands = ['node order.steps.mjs fulfilled.json'];
  if (caseId === 'issue-118-3') contract.boundaryPacket.commands.push('node order.steps.mjs cancelled.json');
  writeJson(file, contract);
  const frozen = digestCandidate(ctx.project);
  const adopted = await step(ctx, { op: 'adopt' });
  if (adopted.exit !== 0) throw new Error('adopt fixture: ' + adopted.stdout + adopted.stderr);
  const authorized = packCommand(ctx, 'kbd-boundary-authorize.mjs', ['--phase', ctx.phase, '--authorizer', contract.decisionOwner]);
  if (authorized.exit !== 0) throw new Error('authorize fixture B4: ' + authorized.stdout + authorized.stderr);
  return { ctx, frozen, contract, scenarioId, contractPath: file };
}

export function runBoundary(prepared, caseId) {
  const { ctx, contractPath } = prepared;
  const contract = readJson(contractPath);
  const [subject, control] = contract.boundaryPacket.commands.map(command => {
    const [, script, data] = command.split(' ');
    return run(process.execPath, [script, data], { cwd: ctx.project, env: ctx.env });
  });
  const evidence = { subject: { exit: subject.exit, stdout: subject.stdout, stderr: subject.stderr } };
  if (control) {
    const { expectedRejection, exitCode } = contract.scenarioMatrix[0].negativeControl;
    evidence.control = { expectedRejection, expectedExit: exitCode, exit: control.exit, output: control.stdout.trimEnd(),
      matches: control.exit === exitCode && new RegExp(expectedRejection, 'u').test(control.stdout.trimEnd()) };
  }
  if (subject.exit !== 1 || subject.stdout.trim() !== 'order=CUSTOMER expected=fulfilled actual=pending') {
    throw new Error('the adopted fixture did not produce its original product failure: ' + subject.stdout + subject.stderr);
  }
  writeJson(path.join(ctx.project, 'b4-receipt.json'), evidence);
  const recorded = packCommand(ctx, 'kbd-item-run.mjs', ['record-packet', '--phase', ctx.phase, '--item', scenarioId,
    '--verdict', 'FAIL', '--attempted', contract.boundaryPacket.commands[0], '--observed', subject.stdout.trim(),
    '--evidence', 'b4-receipt.json', ...candidateFiles.flatMap(file => ['--source', file])]);
  if (recorded.exit !== 0) throw new Error('record failed observation: ' + recorded.stdout + recorded.stderr);
  return { ...evidence, recorder: recorded.stdout.trim(), caseId };
}

// Harness shells may filter environment variables. The launcher forwards only the
// isolated native fixture identity (never the operator's home or model credentials).
export function installLauncher(ctx) {
  const checker = path.join(ctx.surface.packageRoot, 'scripts/kbd-goal-check.mjs');
  const isolated = Object.fromEntries(['HOME', 'USERPROFILE', 'TMPDIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME',
    'XDG_CACHE_HOME', 'PROMETHEUS_DATA_DIR', 'PROMETHEUS_DEVICE_KEY_FILE', 'PROMETHEUS_KBD_CONTROL_PLANE',
    'PROMETHEUS_CONTROL_ENDPOINT', 'PROMETHEUS_LEARNING_CORTEX', 'PROMETHEUS_LEARNING_PK'].map(key => [key, ctx.env[key]]));
  const script = `import { spawnSync } from 'node:child_process';\nimport path from 'node:path';\n` +
    `const result = spawnSync(process.execPath, ${JSON.stringify([checker, '--phase', ctx.phase, '--record'])}, ` +
    `{cwd: ${JSON.stringify(ctx.project)}, env: {...${JSON.stringify(isolated)}, PATH:${JSON.stringify(path.dirname(ctx.prometheusBin))} + path.delimiter + process.env.PATH, SystemRoot:process.env.SystemRoot}, stdio: 'inherit', shell: false});\n` +
    `process.exitCode = result.status ?? 1;\n`;
  writeText(path.join(ctx.project, 'check-goal.mjs'), script);
}
