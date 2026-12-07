// Immutable boundary authorization event for a KBD value phase (VLBV CR-33). Port of the full
// pack's shared/scripts/kbd-boundary-authorize.mjs (1.15.x, #225).
//
// The owner authorizes B4 (or a B5 repair) once the agreed implementation is complete. This
// appends an event to .kbd-orchestrator/phases/<id>/boundary-authorization.json BEFORE the first
// attempt, so closure can tell runner output produced before authorization (passive evidence of
// early execution; report only, no guard) from output of the authorized boundary run.
// Boundaries: skills/kbd-process-orchestrator/references/boundaries.md.
//
// Ordering invariant: contract adopted (phase bound) < implementation complete
// < B4 authorized <= first attempt. A B4 event is refused once an attempt is recorded
// (boundary-results.json or an item-ledger attempt); a B5 event needs a prior B4 event and a
// recorded attempt. `item` scopes a B5 event to the one scenario whose rerun it authorizes
// (full #267; scripts/kbd-item-run.mjs).
//
// Statuses: 0 recorded or ALREADY-AUTHORIZED; 1 usage/io; 2 phase not bound; 3 ordering violated.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { acquireLock } from '../platform/lock.mjs';
import { legacyFailure, legacyRepairApproval, repairBudgetBlocker } from './legacy-repair.mjs';
import { atomicWrite } from '../platform/atomic-write.mjs';
import { bindGrant, currentGrantDecision } from './execution-gate/authority.mjs';
import { phaseDirectory } from './reconcile-artifacts.mjs';
import { remainingLegacyItems, upgradeableRepair } from './execution-gate/legacy.mjs';
import { readLedger } from './worklist.mjs';
import { frozenRepairApproval } from './focused-item.mjs';
import { findKbdRoot, readCanonicalStatus } from './contract-adopt.mjs';
import { readScenarioReadiness } from './scenario-readiness.mjs';
import { isClosed, readDisposition } from './phase-disposition.mjs';

const PHASE_ID = /^[a-z0-9][a-z0-9._-]*$/;
const BOUNDARIES = ['B4', 'B5'];
const KIND = 'kbd.boundary-authorization';

const fail = (status, message) => ({ status, stdout: '', stderr: `kbd-boundary-authorize: ${message}\n` });

function readRecord(file, phase) {
  if (!existsSync(file)) return { record: { schemaVersion: 1, kind: KIND, phaseId: phase, events: [] } };
  try {
    const record = JSON.parse(readFileSync(file, 'utf8'));
    if (record?.kind !== KIND || record.phaseId !== phase || !Array.isArray(record.events)) {
      return { error: `${file} is not a boundary authorization record for ${phase}` };
    }
    return { record };
  } catch {
    return { error: `${file} is not valid JSON` };
  }
}

/**
 * Record one authorization. `options`: { phase, authorizer, boundary = 'B4', reason, project,
 * dispositionFile, spawn, now }. Never throws — returns { status, stdout, stderr }.
 */
export function authorizeBoundary({ phase, authorizer, boundary = 'B4', reason = '', item = '', sources = [], upgradeLegacy = false, describeFailure = false, project, dispositionFile, spawn, now = new Date() } = {}) {
  if (!phase || !phase.split('::').every(part => PHASE_ID.test(part))) return fail(1, '--phase <id> is required (kebab-case)');
  if (!authorizer && !describeFailure) return fail(1, '--authorizer <who> is required');
  if (!BOUNDARIES.includes(boundary)) return fail(1, '--boundary must be B4 or B5');
  if (item && boundary !== 'B5') return fail(1, '--item scopes a B5 repair authorization only');
  if (describeFailure && boundary !== 'B5') return fail(1, '--describe-failure requires --boundary B5');
  if ((boundary === 'B5' || upgradeLegacy) && dispositionFile) return fail(3, 'B5 and legacy upgrades require live canonical state; a fixture cannot grant authority');
  const start = path.resolve(project ?? process.cwd());
  const root = findKbdRoot(start);
  if (!root) return fail(1, 'no .kbd-orchestrator above the working directory');
  const phaseDir = phaseDirectory(root, phase);
  if (!existsSync(phaseDir)) return fail(1, `phase directory ${phaseDir} does not exist`);

  let release;
  try {
    if (!describeFailure) release = acquireLock(path.join(phaseDir, 'boundary-authorization.lock'));
    return recordAuthorization({ phase, phaseDir, root, authorizer, boundary, reason, item, sources, upgradeLegacy, dispositionFile, spawn, now, describeFailure });
  } catch (error) {
    return fail(1, error.message);
  } finally {
    release?.();
  }
}

function recordAuthorization({ phase, phaseDir, root, authorizer, boundary, reason, item, sources, upgradeLegacy, dispositionFile, spawn, now, describeFailure }) {
  const disposition = readDisposition({ root, phase, dispositionFile, spawn });
  const digest = disposition.status === 0 ? disposition.json.binding?.contractDigest ?? null : null;
  if (!digest) {
    return fail(2, `phase ${phase} has no bound contract (adopt it with kbd-contract-adopt.mjs before authorizing a boundary)`);
  }

  const file = path.join(phaseDir, 'boundary-authorization.json');
  const { record, error } = readRecord(file, phase);
  if (error) return fail(1, error);
  if (item && !(item in (disposition.json.binding?.scenarioDigests ?? {}))) {
    return fail(1, `--item ${item} is not a scenario of the bound contract`);
  }
  const ledgerDir = path.join(phaseDir, 'evidence', 'items');
  const ledgerAttempt = existsSync(ledgerDir) && readdirSync(ledgerDir, { withFileTypes: true })
    .some((scenario) => scenario.isDirectory() && !scenario.name.startsWith('_')
      && readdirSync(path.join(ledgerDir, scenario.name), { withFileTypes: true }).some((attempt) => attempt.isDirectory()));
  const resultsExist = existsSync(path.join(phaseDir, 'boundary-results.json')) || ledgerAttempt;
  const priorB4 = record.events.find((e) => e?.boundary === 'B4');

  let validationRepair;
  let legacyRepair;
  let eligibleItems;
  let upgradedRepair;
  if (boundary === 'B4') {
    if (priorB4 && (dispositionFile || priorB4.decisionId) && priorB4.contractDigest === digest) {
      if (!dispositionFile) {
        const current = readCanonicalStatus({ root, spawn });
        if (current.status !== 0 || !currentGrantDecision(current.json, priorB4)) {
          return fail(3, 'The workspace authorization differs from the current native boundary grant.');
        }
      }
      return {
        status: 0,
        stdout: `ALREADY-AUTHORIZED phase=${phase} boundary=B4 at=${priorB4.authorizedAt} contract=${priorB4.contractDigest}\n`,
        stderr: '',
      };
    }
    const oldGrant = priorB4 && !priorB4.decisionId && priorB4.contractDigest === digest && !dispositionFile;
    if (oldGrant) {
      if (isClosed(disposition.json.disposition)) return fail(3, 'A closed phase cannot upgrade B4.');
      const live = readCanonicalStatus({ root, spawn });
      if (live.status !== 0) return fail(2, live.stderr);
      eligibleItems = remainingLegacyItems({ root, phase, phaseDir, status: live.json, binding: disposition.json.binding, authorizer, spawn });
      if ((resultsExist || eligibleItems.length !== Object.keys(disposition.json.binding.scenarioDigests).length) && !upgradeLegacy) {
        return fail(3, 'The owner must use --upgrade-legacy to authorize the remaining untouched items.');
      }
    } else if (resultsExist || upgradeLegacy) {
      return fail(3, 'B4 must precede the first attempt. Upgrading needs the original pre-gate B4 event for this binding.');
    }
  } else {
    const binding = disposition.json.binding;
    const journal = binding.scenarioAdmission != null;
    if (!journal && !priorB4) return fail(3, 'B5 needs a prior B4 authorization');
    if (!journal && !resultsExist) return fail(3, 'B5 needs a recorded boundary attempt');
    if (isClosed(disposition.json.disposition)) return fail(3, 'a closed phase cannot authorize B5');
    const status = readCanonicalStatus({ root, spawn });
    if (status.status !== 0) return fail(2, status.stderr);
    if (journal && !status?.json.validationFreeze) return fail(3, 'scenario repair requires the frozen inventory');
    if (!item) return fail(3, 'B5 requires one exact --item');
    if (describeFailure) {
      if (journal || status.json.validationFreeze) return fail(3, 'use the existing frozen repair gate receipt for this phase');
      const failure = legacyFailure({ status: status.json, binding, phase, phaseDir, scenarioId: item,
        contractDigest: digest, ledger: readLedger(phaseDir) });
      if (!failure.failureDigest) return fail(3, failure.reason);
      return { status: 0, stdout: `Legacy B5 repair ${item} after failure ${failure.failureDigest}\n`, stderr: '' };
    }
    if (status.json.validationFreeze) {
      let readiness;
      if (journal) {
        const result = readScenarioReadiness({ root, phase, contractDigest: digest, spawn });
        if (result.status !== 0) return fail(3, result.stderr);
        readiness = result.view;
      }
      const proof = frozenRepairApproval({ status: status.json, binding, phase, phaseDir, scenarioId: item,
        authorizer, ledger: journal ? undefined : readLedger(phaseDir), readiness });
      if (!proof.approval) return fail(3, proof.reason);
      validationRepair = proof.approval;
      upgradedRepair = record.events.find(event => event.validationRepair?.failedGateId === validationRepair.failedGateId);
    } else {
      const context = { status: status.json, binding, phase, phaseDir, scenarioId: item, authorizer, ledger: readLedger(phaseDir) };
      const proof = legacyRepairApproval(context);
      if (!proof.approval) return fail(3, proof.reason);
      const budgetBlocker = repairBudgetBlocker(context);
      if (budgetBlocker) return fail(3, budgetBlocker);
      legacyRepair = proof.approval;
      upgradedRepair = record.events.find(event => event.legacyRepair?.failureDigest === legacyRepair.failureDigest ||
        event.legacyRepair?.authoritySha256 === legacyRepair.authoritySha256);
    }
    if (upgradeLegacy && !upgradedRepair) return fail(3, 'An upgrade requires the original pre-gate signed repair event.');
    if (upgradedRepair && (!upgradeLegacy || !upgradeableRepair({ root, phase, phaseDir, status: status.json,
      spawn, prior: upgradedRepair, proof: validationRepair ?? legacyRepair, item }))) {
      return fail(3, 'a B5 grant already exists for this signed repair or failure');
    }
  }

  // Millisecond precision: the closure scan compares runner-output mtimes against this instant.
  const event = { boundary, authorizedAt: now.toISOString(), authorizer, contractDigest: digest, ...(item ? { item } : {}), ...(reason ? { reason } : {}),
    ...(validationRepair ? { validationRepair } : {}), ...(legacyRepair ? { legacyRepair } : {}),
    ...(eligibleItems ? { eligibleItems, previousAuthorization: priorB4 } : {}),
    ...(upgradedRepair ? { previousAuthorization: upgradedRepair } : {}) };
  let granted = event;
  if (!dispositionFile) {
    const current = readCanonicalStatus({ root, spawn });
    if (current.status !== 0) return fail(2, current.stderr);
    granted = bindGrant({ root, phase, status: current.json, event, sources, spawn });
  }
  const events = record.events.filter(previous => previous !== upgradedRepair && !(previous === priorB4 && boundary === 'B4' && !previous.decisionId));
  atomicWrite(file, `${JSON.stringify({ ...record, events: [...events, granted] }, null, 2)}\n`);
  return { status: 0, stdout: `AUTHORIZED phase=${phase} boundary=${boundary} at=${granted.authorizedAt} contract=${digest}\n`, stderr: '' };
}
