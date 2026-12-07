// kbd-worklist.mjs — per-item open list for a contract-bound KBD phase (issue #267).
//
// Derives, from the bound contract snapshot, the append-only item ledger
// (<phaseDir>/evidence/items) and canonical gate receipts, which scenarios are
// still open and why. Nothing here writes phase state: the runtime journal and
// the ledger are the only stores; worklist.json / worklist.md are views.
//
import fs from 'node:fs';
import path from 'node:path';
import {
  LEDGER_DIR, readJson, hashFile, gateId, isDigest, selectCommands,
  receiptFor, activeGatesFor, stableJson, sha256
} from './item-contract.mjs';
import {
  focusedSourceDigestMatches, focusedAttemptSelection, focusedBindingBlocker,
  focusedPassBlocker, focusedRecoveryBlocker
} from './focused-item.mjs';
import { itemOracleObservation } from './oracle-observation.mjs';
import { ledgerBlocker, packetBlocker } from './execution-gate/seals.mjs';
export * from './item-contract.mjs';

const PREREQUISITE_DIR = '_prerequisites';
const BUDGET_CLASS_RANK = { measured: 0, estimate: 1, unknown: 2 };
/** Read the item ledger. `present` is true once any attempt directory exists. */
export function readLedger(phaseDir) {
  const root = path.join(phaseDir, LEDGER_DIR);
  const attempts = Object.create(null);
  if (!fs.existsSync(root)) return { present: false, attempts, root };
  for (const scenarioId of fs.readdirSync(root).sort()) {
    const scenarioDir = path.join(root, scenarioId);
    if (scenarioId.startsWith('_') || !fs.statSync(scenarioDir).isDirectory()) continue;
    for (const name of fs.readdirSync(scenarioDir).sort()) {
      const dir = path.join(scenarioDir, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      const read = file => {
        try {
          return readJson(path.join(dir, file));
        } catch {
          return null;
        }
      };
      (attempts[scenarioId] ??= []).push({
        dir, name, attempt: read('attempt.json'), observation: read('observation.json'), settled: read('settled.json'),
      });
    }
    const entries = attempts[scenarioId] ?? [];
    if (entries.some(entry => entry.name.startsWith('focused-'))) {
      const sequence = entry => entry.attempt?.sequence ?? (Number(entry.name.split('-')[0]) || null);
      const created = entry => {
        const info = fs.statSync(entry.dir);
        return info.birthtimeMs || info.mtimeMs;
      };
      const order = entries.every(sequence) ? sequence : created;
      entries.sort((left, right) => order(left) - order(right));
    }
  }
  return { present: Object.keys(attempts).length > 0, attempts, root };
}

export const prerequisiteMarker = (phaseDir, scenarioId, commandId) =>
  path.join(phaseDir, LEDGER_DIR, PREREQUISITE_DIR, `${scenarioId}--${commandId}.json`);

function nextAction(reason, phase, id, boundary, focused) {
  const run = `kbd-item-run.mjs run --phase ${phase} --item ${id}`;
  const authorize = `record the owner's B5 authorization (kbd-boundary-authorize.mjs --boundary B5 --item ${id})`;
  if (reason === 'awaiting-observation') {
    return `read the attempt output, then: kbd-item-run.mjs record --phase ${phase} --item ${id} --verdict <verdict> --attempted <text> --observed <text> --source <path> --evidence <output>`;
  }
  if (focused) {
    if (reason.startsWith('unsettled')) {
      return 'inspect the focused gate and have the enrolled operator settle it with observed terminal child evidence';
    }
    if (reason === 'focused-dispatch-interrupted') {
      return `reconcile the captured dispatch: kbd-item-run.mjs settle --phase ${phase} --item ${id} --reason <text>`;
    }
    if (reason.startsWith('focused-') || reason.startsWith('gate-blocked')) {
      return 'preserve this attempt and its evidence; any rerun requires a fresh authorized grant';
    }
    return 'inspect the original signed grant and retained focused receipts before seeking any new authorization';
  }
  if (reason.startsWith('unsettled')) {
    return `reconcile the lost run's effects, ${authorize}, then: kbd-item-run.mjs settle --phase ${phase} --item ${id}`;
  }
  if (reason.startsWith('receipts-unavailable')) return 'update the prometheus binary, then rerun the finish entry';
  if (boundary === 'B4') return `with the B4 authorization recorded: ${run}`;
  return `complete the agreed repair, ${authorize}, then: ${run}`;
}

/** Why one ledger attempt does not clear its scenario; null when it clears. */
function attemptBlocker({ entry, scenarioId, snapshot, status, binding, phaseDir, projectRoot, phase }) {
  const { attempt, observation, settled, dir } = entry;
  if (entry.name.startsWith('focused-') && attempt?.focusedGrantSha256 !== entry.name.slice('focused-'.length)) {
    return 'focused-missing-evidence(attempt stub is unreadable or lacks its grant identity)';
  }
  if (!attempt) return 'unsettled(attempt record unreadable)';
  let focused;
  let selected;
  try {
    if (attempt.focusedGrantSha256 !== undefined) {
      if (attempt.scenarioId !== scenarioId) return 'identity-mismatch(scenarioId)';
      focused = focusedAttemptSelection({ status, phaseDir, attempt });
    } else selected = selectCommands(snapshot, scenarioId);
  } catch (error) {
    return `identity-mismatch(${error.message})`;
  }
  const planned = focused?.planned ?? [...selected.prerequisites, ...selected.scenario, ...(selected.control ? [selected.control] : [])];
  const scopes = planned.map(command => command.scope);
  const active = activeGatesFor(status, scopes);
  if (active.length) return `unsettled(${active[0].id})`;
  if (focused && (attempt.state !== 'dispatched' || !Object.keys(focused.record.starts ?? {}).length)) {
    return focusedRecoveryBlocker(status, attempt, dir, focused) ?? 'focused-dispatch-interrupted';
  }
  if (attempt.state !== 'dispatched') {
    return settled ? `gate-blocked(abandoned: ${settled.reason})` : `unsettled(attempt ${attempt.attemptId})`;
  }
  if (attempt.phase !== phase) return 'identity-mismatch(phase)';
  if (attempt.projectId !== status.projectId) return 'identity-mismatch(projectId)';
  if (attempt.runId !== status.runId) return 'identity-mismatch(runId)';
  const boundDigest = binding.scenarioDigests?.[scenarioId];
  const carried = attempt.contractDigest !== binding.contractDigest;
  if (focused) {
    const blocker = focusedBindingBlocker(binding, snapshot, focused);
    if (blocker) return blocker;
  } else if (attempt.scenarioDigest !== boundDigest || (carried && (binding.amendedScenarios ?? []).includes(scenarioId))) {
    return 'amended-scenario';
  }
  const ran = new Map((attempt.commands ?? []).map(command => [command.commandId, command]));
  const blocked = (attempt.commands ?? []).find(command => command.outcome === 'blocked');
  if (blocked) return `gate-blocked(${blocked.commandId}: ${blocked.summary ?? 'blocked'})`;
  const failedPrerequisite = (attempt.commands ?? []).find(command =>
    (command.kind === 'build' || command.kind === 'run') && command.outcome !== 'passed');
  if (failedPrerequisite) return `prerequisite-failed(${failedPrerequisite.commandId})`;
  if (!observation) return 'awaiting-observation';
  if (observation.attemptId !== attempt.attemptId) return 'evidence-mismatch(observation belongs to another attempt)';
  const verdict = observation.entry?.status;
  if (verdict === 'FAIL') return 'product-oracle-unmet';
  if (verdict === 'NOT_EXERCISED') return 'not-exercised';
  if (verdict !== 'PASS') return 'blocked-observation';
  const stated = value => typeof value === 'string' && value.trim().length > 0;
  if (!stated(observation.entry.attempted) || !stated(observation.entry.observed)) return 'not-exercised';
  if (!status.latestGateReceipts) return 'receipts-unavailable(update prometheus)';
  const required = focused?.planned ?? [...selected.scenario, ...(selected.control ? [selected.control] : [])];
  if (focused) {
    const blocker = focusedPassBlocker(status, attempt, focused, dir);
    if (blocker) return blocker;
    const applicable = snapshot.boundaryPacket.commands.filter(command => ['build', 'run'].includes(command.kind)
      ? !(command.scenarioIds ?? []).length || command.scenarioIds.includes(scenarioId)
      : command.kind === 'scenario' && (command.scenarioIds ?? []).includes(scenarioId));
    const omitted = applicable.find(command => !focused.planned.some(step => step.id === command.id));
    if (omitted) return `focused-partial-evidence(${omitted.id} was not exercised)`;
  } else {
    if (!selected.control) return 'receipt-mismatch(negative control missing from the bound packet)';
    for (const command of required) {
      const recorded = ran.get(command.id);
      const receipt = receiptFor(status, command.scope, phase);
      if (!recorded || !receipt || receipt.gateId !== recorded.gateId) return `receipt-mismatch(${command.id})`;
      const expected = gateId({ projectId: status.projectId, runId: status.runId, scope: command.scope,
        sourceRevision: receipt.sourceRevision, argv: command.argv });
      if (expected !== receipt.gateId) return `receipt-mismatch(${command.id})`;
      if (command.kind === 'scenario' && (receipt.outcome !== 'passed' || receipt.exitCode !== 0)) {
        return `receipt-mismatch(${command.id}: scenario command did not exit 0)`;
      }
      if (receipt.outcome === 'blocked') return `gate-blocked(${command.id}: ${receipt.summary})`;
    }
  }
  const cited = new Map((observation.evidenceFiles ?? []).map(file => [file.path, file.sha256]));
  for (const command of required) {
    const outputs = [ran.get(command.id).stdout, ran.get(command.id).stderr].filter(Boolean);
    const citedOutput = outputs.find(output => cited.has(output.path));
    if (!citedOutput) return `evidence-mismatch(${command.id} output not cited)`;
  }
  // A cited file must be one this attempt captured, unchanged since the runner hashed it.
  const captured = new Map((attempt.commands ?? []).flatMap(command => [command.stdout, command.stderr])
    .filter(Boolean).map(output => [output.path, output.sha256]));
  for (const [file, digest] of cited) {
    if (!captured.has(file) || captured.get(file) !== digest) return `evidence-mismatch(${file})`;
    if (hashFile(path.join(dir, file)) !== digest) return `evidence-mismatch(${file})`;
  }
  if (snapshot.scenarioMatrix.find(s => s.id === scenarioId)?.oracleFiles) {
    try {
      const result = itemOracleObservation({ context: { root: projectRoot, status, snapshot, binding, phase }, scenarioId,
        selected: required, attempt, dir, verdict: 'PASS', cited: [...cited.keys()] });
      if (stableJson(result) !== stableJson(observation.controlResult)) return 'evidence-mismatch(control comparison)';
    } catch (error) { return 'evidence-mismatch(' + error.message + ')'; }
  }
  const sources = Object.entries(observation.sourceDigests ?? {});
  if (!sources.length) return 'stale-source(no source digests recorded)';
  for (const [source, digest] of sources) {
    const matches = focused ? focusedSourceDigestMatches(projectRoot, source, digest) : hashFile(path.join(projectRoot, source)) === digest;
    if (!matches) return `stale-source(${source})`;
  }
  return null;
}

/** File-level validity of a classic whole-packet results file, as close-eval judges it. */
function classicFileBlocker({ classic, status, binding, projectRoot, phase }) {
  if (classic.phase !== phase) return 'identity-mismatch(phase)';
  if (classic.projectId && classic.projectId !== status.projectId) return 'identity-mismatch(projectId)';
  if (classic.runId !== status.runId) return 'identity-mismatch(runId)';
  if (classic.contractDigest !== binding.contractDigest) return 'identity-mismatch(contractDigest)';
  const sources = Object.entries(classic.sourceDigests ?? {});
  if (!sources.length) return 'stale-source(no source digests recorded)';
  for (const [source, digest] of sources) {
    if (hashFile(path.join(projectRoot, source)) !== digest) return `stale-source(${source})`;
  }
  return null;
}

// Old packets allow S-subcase. Resolve the most specific adopted ID so one
// observation cannot clear a sibling whose ID happens to be its prefix.
export function classicEntries(classic, scenarioId, ids) {
  return (classic?.scenarios ?? []).filter(entry => {
    const owners = ids.filter(id => entry.id === id || String(entry.id).startsWith(id + '-'));
    return owners.sort((a,b) => b.length - a.length)[0] === scenarioId;
  });
}

function classicBlocker(entries) {
  if (entries.some(entry => entry.status === 'FAIL')) return 'product-oracle-unmet';
  const empty = value => value === undefined || value === null || value.length === 0;
  if (entries.some(entry => empty(entry.attempted) || empty(entry.observed) || empty(entry.evidence))) return 'not-exercised';
  if (entries.some(entry => entry.status === 'NOT_EXERCISED')) return 'not-exercised';
  if (entries.some(entry => entry.status !== 'PASS')) return 'blocked-observation';
  return null;
}

export const candidateDispatchBlocked = reason =>
  reason.startsWith('unsettled') || reason.startsWith('gate-blocked') || reason === 'blocked-observation';

/**
 * Derive the open and cleared items of a phase.
 * @param {{snapshot: object, status: object, binding: object, phase: string, phaseDir: string,
 *   projectRoot: string, ledger?: object, classic?: object|null}} input
 */
export function deriveWorklist({ snapshot, status, binding, phase, phaseDir, projectRoot, ledger = readLedger(phaseDir), classic = null }) {
  const unusedGrants = Object.entries(status.focusedGrants ?? {}).filter(([digest, record]) => {
    const grant = record?.manifest;
    return isDigest(digest) && record?.authority?.manifestSha256 === digest && !Object.keys(record.starts ?? {}).length
      && grant && grant.projectId === status.projectId && grant.runId === status.runId && grant.planRevision === status.planRevision
      && grant.ownerChange === status.activePath?.changeId && grant.ownerTask === status.activePath?.taskId
      && grant.phaseId === phase && grant.contractDigest === binding.contractDigest
      && grant.scenarioDigest === binding.scenarioDigests?.[grant.scenarioId];
  });
  const open = [];
  const cleared = [];
  const classicFile = classic ? classicFileBlocker({ classic, status, binding, projectRoot, phase }) : null;
  for (const scenarioId of Object.keys(binding.scenarioDigests ?? {}).sort()) {
    const attempts = ledger.attempts[scenarioId] ?? [];
    const entries = classicEntries(classic, scenarioId, Object.keys(binding.scenarioDigests ?? {}));
    const boundary = attempts.some(entry => !entry.name.startsWith('focused-')) || entries.length ? 'B5' : 'B4';
    let reason;
    let source = null;
    let focused = false;
    if (attempts.length) {
      const entry = attempts.at(-1);
      reason = attemptBlocker({ entry, scenarioId, snapshot, status, binding, phaseDir, projectRoot, phase });
      focused = entry.name.startsWith('focused-');
      source = { kind: 'ledger', attemptId: entry.attempt?.attemptId ?? entry.name, entry };
    } else if (entries.length) {
      reason = classicFile ?? classicBlocker(entries);
      const scenario = snapshot.scenarioMatrix?.find(s => s.id === scenarioId);
      if (!reason && scenario?.oracleFiles) reason = 'evidence-mismatch(frozen oracle requires the item runner capture)';
      source = { kind: 'classic', entries };
    } else {
      reason = 'never-run';
    }
    const sealError = ledgerBlocker(status, phase, scenarioId, attempts) ||
      (!attempts.length && packetBlocker(status, phase, scenarioId, classic?.contractDigest ?? binding.contractDigest, entries));
    if (sealError) reason = 'evidence-seal(' + sealError + ')';
    const priorGrant = source?.entry?.attempt?.focusedGrantSha256;
    let candidateGrant;
    if (priorGrant) {
      const pending = unusedGrants.find(([, record]) => {
        if (record.recoveredFrom !== priorGrant || record.manifest.scenarioId !== scenarioId
          || record.manifest.ownerChange !== status.activePath?.changeId
          || record.manifest.ownerTask !== status.activePath?.taskId) return false;
        try {
          const raw = record.authority.manifestRaw;
          return sha256(raw) === record.authority.manifestSha256
            && JSON.parse(raw).kind === 'kbd.focused-candidate-requalification/v1';
        } catch {
          return false;
        }
      });
      if (pending) {
        [candidateGrant] = pending;
        reason ??= 'candidate-requalification-pending';
      }
    }
    if (reason) {
      const grants = unusedGrants.filter(([, record]) => record.manifest.scenarioId === scenarioId
        && (record.recoveredFrom ? record.recoveredFrom === priorGrant : reason === 'never-run'));
      const candidateBlocked = candidateGrant && candidateDispatchBlocked(reason);
      const action = grants.length === 1 && !candidateBlocked
        ? `kbd-item-run.mjs run --phase ${phase} --item ${scenarioId} --grant ${grants[0][0]}`
        : nextAction(reason, phase, scenarioId, boundary, focused);
      open.push({ id: scenarioId, reason, boundary, nextAction: action, ...(candidateGrant && { candidateGrant }) });
    } else cleared.push({ id: scenarioId, ...source });
  }
  return { phase, contractDigest: binding.contractDigest, open, cleared };
}

function mergeBudget(sources, repairCount) {
  const values = {};
  for (const source of sources) {
    for (const [dimension, reported] of Object.entries(source?.values ?? {})) {
      const known = reported && reported.value !== null && reported.value !== undefined && (reported.class ?? 'unknown') !== 'unknown';
      const current = values[dimension];
      if (!known) {
        values[dimension] = { value: null, class: 'unknown' };
      } else if (!current) {
        values[dimension] = { value: reported.value, class: reported.class };
      } else if (current.class !== 'unknown') {
        const weakest = BUDGET_CLASS_RANK[reported.class] > BUDGET_CLASS_RANK[current.class] ? reported.class : current.class;
        values[dimension] = { value: Math.max(current.value, reported.value), class: weakest };
      }
    }
  }
  const reportedRepairs = values.repairAttempts?.class !== 'unknown' ? values.repairAttempts?.value ?? 0 : 0;
  if (repairCount >= reportedRepairs) values.repairAttempts = { value: repairCount, class: 'measured' };
  return values;
}

/** Digests of the authorization events already spent on an attempt, across every item. */
export const spentAuthorizations = ledger => new Set(Object.values(ledger.attempts).flat()
  .map(entry => entry.attempt?.authorization?.sha256).filter(Boolean));

/** Count of B5 attempts recorded in the ledger across every item. */
export const repairAttemptCount = ledger => Object.values(ledger.attempts).flat()
  .filter(entry => entry.attempt?.boundary === 'B5').length;

/** Compose whole-phase evidence, in the boundary-results.json shape, from cleared items. */
export function composeEvidence({ worklist, status, binding, ledger, classic = null }) {
  if (worklist.open.length) throw new Error('cannot compose closure evidence while items are open');
  const scenarios = [];
  const sourceDigests = {};
  const budgets = [];
  let executedBy = classic?.executedBy;
  let classicUsed = false;
  for (const item of worklist.cleared) {
    if (item.kind === 'classic') {
      classicUsed = true;
      scenarios.push(...item.entries);
      continue;
    }
    const { attempt, observation, name } = item.entry;
    const carried = attempt.contractDigest !== binding.contractDigest;
    scenarios.push({
      ...observation.entry, id: item.id, status: 'PASS', scenarioDigest: attempt.scenarioDigest,
      ...(carried ? { carriedFrom: { contractDigest: attempt.contractDigest } } : {}),
      attemptId: attempt.attemptId, attemptPath: path.join(LEDGER_DIR, item.id, name), evidenceFiles: observation.evidenceFiles,
    });
    Object.assign(sourceDigests, observation.sourceDigests);
    budgets.push(observation.budgetConsumption);
    executedBy = observation.executedBy ?? executedBy;
  }
  if (classicUsed) {
    Object.assign(sourceDigests, classic.sourceDigests);
    budgets.push(classic.budgetConsumption);
  }
  return {
    phase: worklist.phase, projectId: status.projectId, runId: status.runId, contractDigest: binding.contractDigest,
    composedBy: 'kbd-worklist', sourceDigests,
    budgetConsumption: { source: 'composed from item attempts (self-reported per attempt)', values: mergeBudget(budgets, repairAttemptCount(ledger)) },
    ...(executedBy ? { executedBy } : {}),
    scenarios,
  };
}

export function writeAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, bytes);
  fs.renameSync(temporary, file);
}

/** One line per open item, preceded by the summary line. */
export function renderLines(worklist) {
  return [
    `OPEN phase=${worklist.phase} open=${worklist.open.length} cleared=${worklist.cleared.length}`,
    ...worklist.open.map(item => `  ${item.id} ${item.boundary} ${item.reason} -> ${item.nextAction}`),
  ];
}

/** Regenerated views beside the phase's other derived files; never authoritative. */
export function writeViews(phaseDir, worklist) {
  const view = {
    schema: 'kbd.worklist-view/v1', derived: true, phase: worklist.phase, contractDigest: worklist.contractDigest,
    open: worklist.open, cleared: worklist.cleared.map(item => ({ id: item.id, source: item.kind, attemptId: item.attemptId ?? null })),
  };
  writeAtomic(path.join(phaseDir, 'worklist.json'), stableJson(view));
  const rows = worklist.open.map(item => `| ${item.id} | ${item.boundary} | ${item.reason} | ${item.nextAction} |`);
  writeAtomic(path.join(phaseDir, 'worklist.md'), [
    `# Open items — ${worklist.phase}`, '',
    'Derived view. The item ledger and canonical gate receipts are authoritative.', '',
    `Open: ${worklist.open.length}. Cleared: ${worklist.cleared.length}.`, '',
    ...(rows.length ? ['| Item | Boundary | Reason | Next action |', '|---|---|---|---|', ...rows] : ['No open items.']), '',
  ].join('\n'));
}
