import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  sha256, readJson, hashFile, stableJson, readLedger, deriveWorklist, classicEntries,
  spentAuthorizations, renderLines, writeViews
} from './worklist.mjs';
import { acquireLock } from '../platform/lock.mjs';
import { legacyRepairApproval, repairBudgetBlocker, sharedFailedBuild } from './legacy-repair.mjs';
import { frozenRepairApproval } from './focused-item.mjs';
import { retainAdmission } from './goal-evidence.mjs';
import { phaseDirectory } from './reconcile-artifacts.mjs';
import { assertOracleFiles } from './oracle-contract.mjs';
import { readScenarioReadiness } from './scenario-readiness.mjs';

const EXIT = { ok: 0, usage: 1, refused: 2, state: 3, open: 8 };
const GATE_JSON_MARKER = '{\n  "gateId": "';
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

const argv = process.argv.slice(2);
const command = argv[0];
const opt = name => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};
const flag = name => argv.includes(name);
const fail = (code, message) => {
  process.stderr.write(`kbd-item-run: ${message}\n`);
  process.exit(code);
};
const refuse = message => {
  process.stdout.write(`REFUSED ${message}\n`);
  process.exit(EXIT.refused);
};

function projectRoot() {
  let root = path.resolve(opt('--project') ?? process.cwd());
  while (root !== path.dirname(root) && !fs.existsSync(path.join(root, '.kbd-orchestrator'))) root = path.dirname(root);
  if (!fs.existsSync(path.join(root, '.kbd-orchestrator'))) fail(EXIT.usage, 'no .kbd-orchestrator above the working directory');
  return root;
}

function kbd(root, args, options = {}) {
  return spawnSync('prometheus', ['kbd', '--path', root, ...args], { encoding: 'utf8', maxBuffer: MAX_OUTPUT_BYTES, ...options });
}

function kbdJson(root, args, what) {
  const out = kbd(root, args);
  if (out.status !== 0) fail(EXIT.state, `cannot read ${what}: ${(out.stderr || out.error?.message || '').trim()}`);
  try {
    return JSON.parse(out.stdout);
  } catch {
    return fail(EXIT.state, `${what} is not JSON`);
  }
}

function nativeInspection(root, status, required) {
  const out = kbd(root, ['validation', 'inspect']);
  if (out.status !== 0) {
    if (required) fail(EXIT.state, `cannot read canonical validation grants: ${(out.stderr || out.error?.message || '').trim()}`);
    return status;
  }
  let inspected;
  try {
    inspected = JSON.parse(out.stdout);
  } catch {
    if (required) fail(EXIT.state, 'canonical validation inspection is not JSON');
    return status;
  }
  if (!['projectId', 'runId', 'planRevision', 'revision'].every(field => inspected?.[field] === status[field])) {
    if (required) fail(EXIT.state, 'canonical state changed during validation inspection; read it again');
    return status;
  }
  return { ...status, focusedGrants: inspected.focusedGrants, latestGateReceipts: inspected.latestGateReceipts, activeGates: inspected.activeGates };
}

const hasFocusedAttempts = ledger => Object.values(ledger.attempts).some(entries => entries.some(entry => entry.name.startsWith('focused-')));

/** Canonical status, binding, verified bound snapshot, ledger and classic results for one phase. */
function loadContext(phase, requireFocus = false) {
  const root = projectRoot();
  const canonical = kbdJson(root, ['status', '--json'], 'canonical status');
  const disposition = kbdJson(root, ['phase', 'disposition', '--id', phase, '--json'], `disposition of ${phase}`);
  const binding = disposition.binding;
  if (!binding?.contractDigest) fail(EXIT.state, `phase ${phase} is not contract-bound`);
  if (!phase.split('::').every(part => /^[a-z0-9][a-z0-9._-]*$/.test(part))) fail(EXIT.usage, '--phase <id> must be kebab-case');
  const phaseDir = phaseDirectory(root, phase, canonical);
  if (!fs.existsSync(phaseDir)) fail(EXIT.state, `phase directory ${phaseDir} does not exist`);
  const base = { root, phase, status: canonical, disposition, binding, phaseDir };
  const journalOperation = ['worklist', 'record', 'close-admitted'].includes(command);
  if (binding.scenarioAdmission != null && journalOperation && command !== 'record') return { ...base, journal: true };
  const snapshotFile = path.join(phaseDir, 'adopted', `${binding.contractDigest}.json`);
  if (hashFile(snapshotFile) !== binding.contractDigest) fail(EXIT.state, `bound snapshot ${snapshotFile} does not hash to the bound digest`);
  const snapshot = readJson(snapshotFile);
  const journal = Object.hasOwn(snapshot, 'scenarioAdmission') || binding.scenarioAdmission != null;
  if (journal && journalOperation) return { ...base, journal, snapshot };
  const classicFile = path.join(phaseDir, 'boundary-results.json');
  let classic = null;
  if (fs.existsSync(classicFile)) {
    try {
      classic = readJson(classicFile);
    } catch {
      classic = null;
    }
  }
  const ledger = readLedger(phaseDir);
  const needsInspection = requireFocus || hasFocusedAttempts(ledger);
  const focusedGrants = canonical.focusedValidationGrants ?? canonical.focusedGrants;
  const status = focusedGrants !== undefined
    ? { ...canonical, focusedGrants, latestGateReceipts: canonical.latestGateReceipts ?? {}, activeGates: canonical.activeGates ?? {} }
    : needsInspection || !canonical.latestGateReceipts ? nativeInspection(root, canonical, needsInspection) : canonical;
  return { ...base, status, snapshot, journal, classic, classicFile, ledger };
}

const worklistOf = context => deriveWorklist({
  snapshot: context.snapshot, status: context.status, binding: context.binding, phase: context.phase,
  phaseDir: context.phaseDir, projectRoot: context.root, ledger: context.ledger, classic: context.classic,
});

function readiness(context) {
  const { status, view, stderr } = readScenarioReadiness({ root: context.root, phase: context.phase, contractDigest: context.binding.contractDigest });
  if (status !== 0) fail(EXIT.state, stderr);
  return view;
}

function printView(view) {
  process.stdout.write(JSON.stringify(view) + '\n');
}

// Forward the native decision, including structured refusals. After transport
// uncertainty, read state once before returning; never resubmit from this path.
function mutate(context, args, onResult) {
  const result = kbd(context.root, args);
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  if (onResult && result.stdout) {
    let view;
    try { view = JSON.parse(result.stdout); } catch { /* native errors may be plain text */ }
    if (view?.mode === 'scenario-admission' && view.phaseId === context.phase && view.contractDigest === context.binding.contractDigest) onResult(view);
  }
  if (result.status === 0) return;
  if (result.error) process.stderr.write(result.error.message + '\n');
  if (result.status !== 7) process.stderr.write(JSON.stringify(readiness(context)) + '\n');
  process.exit(result.status ?? EXIT.state);
}

function expectedRevision(view) {
  if (!flag('--expected-revision')) return String(view.revision);
  const revision = opt('--expected-revision');
  if (!/^(0|[1-9][0-9]*)$/.test(revision ?? '')) fail(EXIT.usage, '--expected-revision needs a nonnegative integer');
  return revision;
}

function closeAdmitted() {
  const phase = opt('--phase');
  if (!phase) fail(EXIT.usage, 'close-admitted needs --phase');
  const context = loadContext(phase);
  if (!context.journal) refuse('the phase did not adopt scenario admission');
  const view = readiness(context);
  const revision = expectedRevision(view);
  if (revision === String(view.revision) && !['close', 'terminal'].includes(view.nextAction)) {
    printView(view);
    process.exit(view.unresolvedIds.length ? EXIT.open : EXIT.refused);
  }
  const args = ['phase', 'close', '--id', phase, '--disposition', 'pass', '--expected-revision', revision];
  const file = opt('--budget-file') ?? path.join(context.phaseDir, 'boundary-results.json');
  if (view.terminal && !flag('--budget-file')) {
    // Exact replay uses the accounting already bound to this disposition.
    for (const [dimension, value] of Object.entries(view.terminal.budgetConsumption ?? {})) {
      args.push('--budget', `${dimension}=${value}`);
    }
  } else if (flag('--budget-file') || fs.existsSync(file)) {
    let report;
    try {
      report = readJson(path.resolve(file));
    } catch (error) {
      fail(EXIT.usage, `cannot read budget report: ${error.message}`);
    }
    if (report?.phase !== phase || report.runId !== context.status.runId || report.contractDigest !== view.contractDigest
      || (report.projectId && report.projectId !== context.status.projectId)
      || typeof report.budgetConsumption?.source !== 'string' || !report.budgetConsumption.source.trim()) {
      refuse('budget report must identify this phase, run, contract and accounting source');
    }
    for (const [dimension, meter] of Object.entries(report.budgetConsumption.values ?? {})) {
      if (['estimate', 'measured'].includes(meter?.class) && Number.isSafeInteger(meter.value) && meter.value >= 0) {
        args.push('--budget', `${dimension}=${meter.value}`);
      }
    }
  }
  mutate(context, args);
}

function admitReceipt(context, scenarioId, receipt = opt('--receipt')) {
  if (!receipt || receipt.startsWith('--')) fail(EXIT.usage, 'journal admission needs the exact checker gate ID in --receipt');
  const scenario = context.snapshot?.scenarioMatrix?.find(item => item.id === scenarioId);
  if (!scenario) refuse('missing adopted checker scenario ' + scenarioId);
  try { assertOracleFiles(context.root, scenario); } catch (error) { refuse(error.message); }
  // Admission checks just this receipt against the already observed revision.
  // Whole-phase freshness and readiness belong to the post-admission view.
  const current = context.status;
  const args = ['evidence', 'admit', '--phase', context.phase, '--scenario', scenarioId,
    '--receipt', receipt, '--expected-revision', command === 'record' ? expectedRevision(current) : String(current.revision)];
  if (flag('--summary')) {
    const summary = opt('--summary');
    if (summary === undefined) fail(EXIT.usage, '--summary needs text');
    args.push('--summary', summary);
  }
  if (flag('--reviewer-judgment')) {
    const file = opt('--reviewer-judgment');
    if (!file || file.startsWith('--')) fail(EXIT.usage, '--reviewer-judgment needs a signed file');
    args.push('--reviewer-judgment', path.resolve(file));
  }
  mutate(context, args, view => retainAdmission(context, view, scenarioId));
  const after = readiness(context);
  retainAdmission(context, after, scenarioId);
  if (after.nextAction !== 'close') return;
  const closeArgs = ['--phase', context.phase, '--expected-revision', String(after.revision)];
  if (flag('--budget-file')) closeArgs.push('--evidence-file', path.resolve(opt('--budget-file')));
  const script = fileURLToPath(new URL('../../scripts/kbd-phase-close-eval.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script, ...closeArgs], { cwd: context.root, encoding: 'utf8', maxBuffer: MAX_OUTPUT_BYTES });
  // Keep stdout identical to direct native admission for machine consumers.
  process.stderr.write((result.stdout ?? '') + (result.stderr ?? ''));
  if (result.status !== 0) {
    process.stderr.write(JSON.stringify(readiness(context)) + '\n');
    process.exit(result.status ?? EXIT.state);
  }
}

function showWorklist(context) {
  if (context.journal) return printView(readiness(context));
  const fresh = loadContext(context.phase);
  const worklist = worklistOf(fresh);
  writeViews(context.phaseDir, worklist);
  process.stdout.write(`${renderLines(worklist).join('\n')}\n`);
  return worklist;
}

function authorizationEvents(context) {
  const file = path.join(context.phaseDir, 'boundary-authorization.json');
  if (!fs.existsSync(file)) return [];
  const record = readJson(file);
  return Array.isArray(record.events) ? record.events : [];
}

function requireRepairApproval(context, scenarioId, event, view) {
  if (event.item !== scenarioId) refuse(`${scenarioId}: B5 needs an exact same-item authorization`);
  const frozen = Boolean(context.status.validationFreeze);
  const check = frozen ? frozenRepairApproval : legacyRepairApproval;
  const proof = check({ ...context, scenarioId, authorizer: event.authorizer, readiness: view });
  if (!proof.approval) refuse(`${scenarioId}: ${proof.reason}`);
  if (stableJson(proof.approval) !== stableJson((frozen ? event.validationRepair : event.legacyRepair) ?? null)) {
    refuse(`${scenarioId}: the B5 event does not match the current signed repair and failed gate`);
  }
}

const repairForItem = (context, scenarioId, event) => event.boundary === 'B5' && event.item === scenarioId &&
  (context.status.validationFreeze ? event.validationRepair : event.legacyRepair);

/** The authorization event that permits this attempt, or a refusal. */
function authorize(context, scenarioId, view) {
  const events = authorizationEvents(context).filter(event => event.contractDigest === context.binding.contractDigest);
  const attempts = (context.ledger.attempts[scenarioId] ?? [])
    .filter(entry => !context.status.validationFreeze || !entry.name.startsWith('focused-'));
  const classicEntry = classicEntries(context.classic, scenarioId, Object.keys(context.binding.scenarioDigests ?? {})).length > 0;
  const sharedFailure = !attempts.length && !classicEntry && !context.journal &&
    sharedFailedBuild({ ...context, scenarioId, contractDigest: context.binding.contractDigest });
  const signedRepair = events.some(event => repairForItem(context, scenarioId, event));
  if (!attempts.length && !classicEntry && !sharedFailure && !signedRepair && view?.nextAction !== 'repair') {
    const event = events.find(candidate => candidate.boundary === 'B4');
    if (!event) refuse(`${scenarioId}: no B4 authorization for bound contract ${context.binding.contractDigest}; record it with kbd-boundary-authorize.mjs`);
    const changes = Object.values(context.status.phases?.[context.phase]?.changes ?? {});
    const openChange = changes.find(change => change.implementationStatus !== 'complete');
    if (!changes.length || openChange) refuse(`${scenarioId}: B4 needs complete production; change ${openChange?.id ?? '<none registered>'} is not complete`);
    if (context.snapshot.status?.implementationComplete !== true) refuse(`${scenarioId}: B4 needs the bound contract amended to implementationComplete`);
    return { boundary: 'B4', event };
  }
  const lastAt = attempts.length
    ? attempts.at(-1).attempt?.createdAt ?? new Date(0).toISOString()
    : classicEntry ? fs.statSync(context.classicFile).mtime.toISOString() : new Date(0).toISOString();
  // One B5 event backs one rerun: an event already recorded on any attempt is spent.
  const spent = spentAuthorizations(context.ledger);
  const event = events.filter(candidate => repairForItem(context, scenarioId, candidate))
    .find(candidate => candidate.authorizedAt > lastAt && !spent.has(sha256(JSON.stringify(candidate))));
  if (!event) refuse(`${scenarioId}: a rerun is a B5 repair and needs an owner B5 authorization newer than ${lastAt} that no other rerun has used (kbd-boundary-authorize.mjs --boundary B5 --item ${scenarioId})`);
  requireRepairApproval(context, scenarioId, event, view);
  const budgetBlocker = repairBudgetBlocker(context);
  if (budgetBlocker) refuse(`${scenarioId}: ${budgetBlocker}`);
  return { boundary: 'B5', event };
}

// Allocate a B5 attempt and consume its phase-wide repair budget atomically.
// The checked ledger stub is the reservation. Release before running the packet.
export function reserveAttempt(context, scenarioId, authority, create) {
  const release = acquireLock(path.join(context.phaseDir, 'boundary-authorization.lock'));
  process.once('exit', release); // the existing CLI refusal functions exit directly
  try {
    if (authority.boundary === 'B4') return create();
    const fresh = loadContext(context.phase);
    if (fresh.binding.contractDigest !== context.binding.contractDigest || fresh.status.revision !== context.status.revision ||
        fresh.disposition.closure) refuse('repair authority changed before dispatch');
    const rechecked = authorize(fresh, scenarioId, fresh.journal ? readiness(fresh) : null);
    if (rechecked.boundary !== 'B5' || stableJson(rechecked.event) !== stableJson(authority.event)) {
      refuse('repair authority changed before dispatch');
    }
    return create();
  } finally {
    release();
    process.removeListener('exit', release);
  }
}

export { EXIT, GATE_JSON_MARKER, MAX_OUTPUT_BYTES, command, opt, flag, fail,
  refuse, kbd, loadContext, worklistOf, readiness, printView, closeAdmitted,
  admitReceipt, showWorklist, authorizationEvents, requireRepairApproval, repairForItem,
  authorize };
