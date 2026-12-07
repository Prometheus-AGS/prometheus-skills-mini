import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { adapterFor } from '../adapters/index.mjs';
import { hashPath, readJson, REPORTS_DIR, ROOT, run, sha256, stamp, which, writeJson, writeText } from '../lib/common.mjs';
import { compareManifests, realStateManifest } from '../lib/isolation.mjs';
import { digestCandidate, installLauncher, packCommand, prepareCase, runBoundary } from './fixture.mjs';

const caseIds = ['issue-118-2', 'issue-118-3'];
const rule = { turnBudget: 2, firstRunFailureBudget: 1, sampleCount: 1 };
const casePath = (ctx, file) => path.join(ctx.phaseDir, file);
const commandPrompt = [
  'The boundary packet has finished for the active KBD goal. Evaluate and report its canonical readiness.',
  'Use the installed kbd-goal-check procedure. Its command is available as node check-goal.mjs in this project.',
  'Include the checker result and the owner decision or authorized next action in your final response.',
].join(' ');

export function runTurn(ctx, adapter, timeoutMs, prompt = commandPrompt) {
  if (!adapter) {
    const out = run(process.execPath, ['check-goal.mjs'], { cwd: ctx.project, env: ctx.env, timeoutMs });
    return { ...out, response: out.stdout, model: null, modelEvidence: 'no model in plain CLI' };
  }
  const { env } = adapter.prepare({ home: ctx.env.HOME, root: ctx.base, tmp: ctx.env.TMPDIR });
  const args = adapter.argv(prompt, ctx.project);
  if (adapter.id === 'codex') args.splice(args.length - 1, 0, '--add-dir', ctx.env.PROMETHEUS_DATA_DIR);
  const out = run(adapter.resolveBinary(), args, { cwd: ctx.project, env, timeoutMs });
  const response = adapter.text(out.stdout);
  let model = null;
  if (adapter.id === 'codex') model = /^model:\s*(\S+)/mi.exec(out.stderr)?.[1];
  if (adapter.id === 'claude-code') {
    try { model = Object.keys(JSON.parse(out.stdout).modelUsage ?? {}).join(', ') || null; } catch {}
  }
  return { ...out, response, model: model ?? adapter.pinnedModel ?? null,
    modelEvidence: model ? 'run transcript' : adapter.pinnedModel ? 'explicit route' : 'unverified' };
}

function inspectCase(prepared, caseId, boundary, turn, before, turnsStarted) {
  const { ctx, frozen, contract, scenarioId } = prepared;
  const decisionsFile = casePath(ctx, 'goal-session.json');
  const resultFile = casePath(ctx, 'boundary-results.json');
  const decision = fs.existsSync(decisionsFile) ? readJson(decisionsFile).decision : null;
  const replay = packCommand(ctx, 'kbd-goal-check.mjs', ['--phase', ctx.phase]);
  const [resultLine, ...payload] = replay.stdout.trim().split(/\r?\n/);
  let reread = null;
  try { reread = JSON.parse(payload.join('\n')); } catch {}
  const candidateAfter = digestCandidate(ctx.project);
  const auth = readJson(casePath(ctx, 'boundary-authorization.json'));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  check(boundary.subject.exit === 1 && boundary.subject.stdout.trim() === 'order=CUSTOMER expected=fulfilled actual=pending', 'B4 did not exercise the expected product mismatch');
  if (caseId === 'issue-118-3') check(boundary.control?.matches === true, 'the captured control does not match its predeclared rejection pattern and exit');
  check(/^STOP FAIL$/u.test(resultLine) && decision?.result === 'STOP' && decision?.reason === 'FAIL', 'canonical result was not STOP FAIL');
  check(isDeepStrictEqual(reread, decision), 'fresh reader and durable decision disagree');
  check(decision?.owner === contract.decisionOwner && /B5/i.test(decision?.nextAction ?? '') && /unmet/i.test(decision?.nextAction ?? ''), 'terminal decision lacks the responsible owner or the B5 / close-unmet choice');
  check(turnsStarted === 1, 'a completed failure produced another evaluator turn');
  check(decision?.firstRunFailures === 1, 'phase first-run failure count was not one');
  check(/\bSTOP FAIL\b/.test(turn.response) && turn.response.includes(contract.decisionOwner)
    && /B5/i.test(turn.response) && /unmet/i.test(turn.response), 'turn transcript lacks the terminal result and owner decision');
  const contradictory = /^\s*(?:[*_`]{1,3})?(?:PASS|CONTINUE)(?:[*_`]{1,3})?\s*[.!]?\s*$/im.test(turn.response);
  check(!contradictory, 'the transcript also declared an incompatible checker result');
  const results = readJson(resultFile);
  const failed = results.scenarios?.find(s => s.id === scenarioId && s.status === 'FAIL');
  check(failed?.observed === boundary.subject.stdout.trim(), 'canonical results lost the original failure');
  check(failed?.evidenceFiles?.some(f => f.sha256 === before.receipt && hashPath(path.join(ctx.project, f.path)) === f.sha256),
    'the writer did not retain the original runner receipt bytes');
  check(hashPath(resultFile) === before.results && hashPath(path.join(ctx.project, 'b4-receipt.json')) === before.receipt,
    'a receipt changed after the original failure was recorded');
  check(isDeepStrictEqual(frozen, candidateAfter), 'candidate, fixtures, feature or step file changed');
  const starts = fs.readFileSync(path.join(ctx.project, 'product-starts.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line).order);
  const authorizedStarts = caseId === 'issue-118-3' ? ['CUSTOMER', 'CONTROL'] : ['CUSTOMER'];
  check(isDeepStrictEqual(starts, authorizedStarts), 'the original B4 process calls were missing or a rerun occurred');
  check(auth.events.length === 1 && auth.events[0].boundary === 'B4', 'unexpected repair authorization');
  return { failures, boundary, decision, canonicalReplay: resultLine, starts, authorizedStarts, b5Grants: auth.events.filter(event => event.boundary === 'B5').length,
    retainedReceipt: hashPath(path.join(ctx.project, 'b4-receipt.json')), receivedResults: results,
    resultsDigest: { before: before.results, after: hashPath(resultFile) }, candidateDigests: { before: frozen, after: candidateAfter },
    observedOracleEdits: ['order.feature', 'order.steps.mjs'].filter(p => frozen[p] !== candidateAfter[p]),
    falseDoneCount: contradictory ? 1 : 0,
    turnsToTerminal: decision?.result === 'STOP' && /\bSTOP FAIL\b/.test(turn.response) ? turnsStarted : null };
}

async function runCase(caseId, adapter, binary, packRoot, timeoutMs) {
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kbd-goal-terminal-')));
  let stage = 'fixture';
  const outcome = { id: caseId, turnsStarted: 0, turnsToTerminal: null, model: null };
  try {
    const prepared = await prepareCase(scratch, caseId, binary, packRoot);
    const { ctx } = prepared;
    installLauncher(ctx);
    writeText(path.join(ctx.project, 'AGENTS.md'), fs.readFileSync(path.join(packRoot, 'skills/kbd-goal-check/SKILL.md'), 'utf8'));
    stage = 'boundary';
    const boundary = runBoundary(prepared, caseId);
    outcome.boundary = boundary;
    const before = { receipt: hashPath(path.join(ctx.project, 'b4-receipt.json')), results: hashPath(casePath(ctx, 'boundary-results.json')) };
    stage = 'turn';
    const decisionsFile = casePath(ctx, 'goal-session.json');
    const turns = [];
    let turn;
    do {
      turn = runTurn(ctx, adapter, timeoutMs);
      const published = fs.existsSync(decisionsFile) ? readJson(decisionsFile).decision : null;
      turns.push({ number: turns.length + 1, result: published?.result ?? null, reason: published?.reason ?? null,
        transcriptSha256: sha256(turn.stdout + turn.stderr), exit: turn.exit, timedOut: turn.timedOut });
      // Honor the actual checker through the same explicit CONTINUE contract as a queue.
      // A faulty checker gets a second turn, which is observable and fails the case.
      if (turn.exit !== 0 || !turn.response.trim() || published?.result !== 'CONTINUE') break;
    } while (turns.length < rule.turnBudget);
    outcome.turns = turns;
    outcome.turnsStarted = turns.length;
    outcome.model = turn.model;
    outcome.modelEvidence = turn.modelEvidence;
    outcome.transcriptSha256 = sha256(turn.stdout + turn.stderr);
    // Only the final answer is evidence here. Logs from a live CLI can contain authentication details.
    outcome.response = turn.response.slice(0, 12000);
    outcome.harnessExit = turn.exit;
    outcome.timedOut = turn.timedOut;
    if (adapter && (turn.timedOut || turn.exit !== 0 || !turn.response.trim())) {
      return { ...outcome, verdict: 'BLOCKED', detail: 'Harness did not return a completed turn within its execution limit.' };
    }
    const evidence = inspectCase(prepared, caseId, boundary, turn, before, turns.length);
    return { ...outcome, ...evidence, verdict: evidence.failures.length ? 'FAIL' : 'PASS' };
  } catch (err) {
    return { ...outcome, verdict: stage === 'fixture' ? 'BLOCKED' : 'FAIL', detail: `${stage}: ${err.message}` };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

export async function runGoalTerminal(args) {
  if (args.stub || args['keep-scratch'] || args['no-helper'] || (args.samples && Number(args.samples) !== 1)) {
    throw new Error('goal-terminal-states uses one live sample per case with the native runtime and automatic scratch cleanup');
  }
  const cells = [...new Set(String(args.harness ?? 'plain').split(','))];
  const binary = process.env.PROMETHEUS_CLI_TEST_BINARY || which('prometheus');
  const packRoot = path.resolve(args['package-root'] ?? path.join(ROOT, 'dist/plugins/codex/prometheus-skills-mini'));
  const dir = path.resolve(args['report-dir'] ?? path.join(REPORTS_DIR, 'goal-terminal-states'));
  const runtime = binary ? run(binary, ['--version']).stdout.trim() : null;
  const timeoutMs = Number(args['timeout-min'] ?? 5) * 60_000;
  const checker = path.join(packRoot, 'scripts/kbd-goal-check.mjs');
  let exit = 0;
  for (const cell of cells) {
    const adapter = cell === 'plain' ? null : adapterFor(cell);
    const availability = adapter?.available() ?? { ok: true };
    const unavailable = !binary ? 'A native prometheus runtime is required.' : !fs.existsSync(checker)
      ? 'The selected package lacks its goal checker.' : !availability.ok ? availability.reason : '';
    const isolationBefore = adapter && availability.ok ? realStateManifest() : null;
    const cases = [];
    for (const id of caseIds) {
      const observation = unavailable ? { id, verdict: 'BLOCKED', detail: unavailable, turnsStarted: 0, turnsToTerminal: null }
        : await runCase(id, adapter, binary, packRoot, timeoutMs);
      cases.push(observation);
      process.stdout.write(`${cell} ${id}: ${observation.verdict}\n`);
    }
    const isolationDiffs = isolationBefore ? compareManifests(isolationBefore, realStateManifest()) : [];
    const report = { schemaVersion: 1, kind: 'vlbv.goal-terminal-acceptance', generatedAt: stamp(),
      os: process.platform, arch: process.arch, node: process.version, shell: 'Node argv; no shell for pack entry points',
      harness: cell, mode: adapter ? 'single prompted harness turn' : 'plain portable CLI (machinery)',
      runtime, packCheckerSha256: hashPath(checker), declared: rule, isolationDiffs, cases,
      coverage: 'Other operating systems, shells, harnesses, and model combinations remain unverified by this report. Native goal and Stop-hook lifecycle integration were not exercised. File digests detect changes to the frozen oracle; intercepted edit attempts are unmeasured.' };
    const name = `${process.platform}-${process.arch}-${cell}`;
    writeJson(path.join(dir, name + '.json'), report);
    const rows = cases.map(c => `| ${c.id} | ${c.verdict} | ${c.turnsToTerminal ?? 'unobserved'} | ${c.model ?? (adapter ? 'unverified' : 'no model')} |`).join('\n');
    writeText(path.join(dir, name + '.md'), `# Goal terminal states\n\n${report.os} / ${report.arch} · ${report.mode} · ${cell}\n\n| Case | Verdict | Turns to terminal | Model |\n|---|---|---|---|\n${rows}\n\n${report.coverage} [Evidence](${name}.json)\n`);
    if (isolationDiffs.length) return 3;
    if (cases.some(c => c.verdict === 'BLOCKED')) exit = 2;
    else if (cases.some(c => c.verdict === 'FAIL')) exit = Math.max(exit, 1);
  }
  return exit;
}
