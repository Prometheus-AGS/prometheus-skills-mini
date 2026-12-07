// Oracle identities are part of the scenario digest in the owner-bound contract.
import fs from 'node:fs';
import path from 'node:path';
import { isDigest, sha256 } from './item-contract.mjs';

export function oracleEntries(scenario) {
  if (!Object.hasOwn(scenario, 'oracleFiles')) return [];
  const files = scenario.oracleFiles;
  const entries = [];
  for (const kind of ['features', 'steps']) {
    const group = files?.[kind];
    if (!group || typeof group !== 'object' || Array.isArray(group) || !Object.keys(group).length) {
      throw new Error(`${scenario.id}: oracleFiles.${kind} must name project files and SHA-256 digests`);
    }
    for (const [name, digest] of Object.entries(group)) {
      if (/[\\:\x00-\x1f]/.test(name) || name.split('/').some(part => !part || part === '.' || part === '..')
          || !isDigest(digest) || (kind === 'features' && !name.endsWith('.feature'))) {
        throw new Error(`${scenario.id}: invalid ${kind} file identity: ${name}`);
      }
      entries.push([name, digest]);
    }
  }
  if (new Set(entries.map(([name]) => name)).size !== entries.length) throw new Error(`${scenario.id}: duplicate oracle file`);
  return entries;
}

export function assertOracleFiles(root, scenario, required = false) {
  const entries = oracleEntries(scenario);
  if (required && !entries.length) throw new Error(`${scenario.id}: PASS requires adopted feature and step identities; obtain an owner-signed amendment`);
  const base = fs.realpathSync(root);
  for (const [name, digest] of entries) {
    const file = path.join(base, name);
    if (!fs.existsSync(file) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile() || sha256(fs.readFileSync(file)) !== digest) {
      throw new Error(`${scenario.id}: adopted oracle changed or missing: ${name}`);
    }
  }
}

export function assertPreparedOracleFiles(scenario, manifest) {
  for (const [name, digest] of oracleEntries(scenario)) {
    if (manifest?.inputDigests?.[name] !== digest) {
      throw new Error(scenario.id + ': signed focused input differs from the adopted oracle: ' + name);
    }
  }
}

// Require evidence of a planning position, or the untouched canonical task registry.
// An amendment is independently authorized by bind-contract, which verifies its signature.
export function checkInitialOraclePosition(contract, state) {
  const { phaseId } = contract.identity;
  const active = state.activePath;
  const phase = state.phases?.[phaseId];
  const tasks = Object.values(phase?.changes ?? {}).flatMap(change => Object.values(change.tasks ?? {}));
  const pending = value => value === 'pending';
  const untouched = tasks.length && tasks.every(task => pending(task.status ?? task.implementationStatus));
  const planning = ['assess', 'analyze', 'spec', 'plan'].includes(active?.stageId);
  if (active?.phaseId !== phaseId || (active.stageId && !planning)
      || contract.status?.implementationComplete || (!untouched && !planning)
      || tasks.some(task => task.status && !pending(task.status))) {
    throw new Error('first oracle freeze requires a pre-generation phase; a late checker needs an independently signed amendment');
  }
}

export function validateControl(control) {
  const pattern = control?.expectedRejection;
  const suppliedPattern = typeof pattern === 'string' && pattern.startsWith('^') && pattern.endsWith('$');
  const exit = control?.exitCode;
  if (exit !== undefined && (!Number.isInteger(exit) || exit < 0 || exit > 255)) throw new Error('negativeControl.exitCode must be an integer from 0 to 255');
  if (!suppliedPattern && exit === undefined) throw new Error('negative control requires an exact exitCode or anchored expectedRejection output pattern');
  return { pattern: suppliedPattern ? new RegExp(pattern, 'u') : null, exit };
}

export function matchesOutput(pattern, bytes) {
  const output = bytes.toString('utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
  const match = pattern.exec(output);
  return Boolean(match && match.index === 0 && match[0].length === output.length);
}

export function compareControl(scenario, stdout, exitCode) {
  const { pattern, exit } = validateControl(scenario.negativeControl);
  const matches = (!pattern || matchesOutput(pattern, stdout)) && (exit === undefined || exitCode === exit);
  return { commandRef: scenario.negativeControl.commandRef, expectedRejection: pattern?.source ?? null,
    expectedExit: exit ?? null, exitCode, stdoutSha256: sha256(stdout), matches };
}
