import fs from 'node:fs';
import path from 'node:path';
import { spawnExecutable } from '../spawn.mjs';

export const controlFields = [
  'toolBlocking', 'stopControl', 'hookFailureMode', 'subagentCoverage', 'hookTrust', 'configScope', 'windowsShellTools',
];
const dimensions = ['terminationTendency', 'residentContextChars', 'toolCallReliability', 'skillTriggerRate'];
const roleNames = ['implement', 'boundary-verify', 'close-out', 'review'];
const caseIds = ['issue-118-1','issue-118-2','issue-118-3'];
const sourceUrl = value => typeof value === 'string' && /^https?:\/\/[^\s]+$/.test(value);

/** Evidence is published from the committed tree, not an arbitrary file staged beside a candidate. */
export function committedText(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) ||
      relative.split(/[\\/]/).some(segment => segment === '..' || segment === '.')) return null;
  const name = relative.split(path.sep).join('/');
  const file = path.join(root, relative);
  const receipt = spawnExecutable('git', ['show', 'HEAD:' + name], { cwd: root });
  if (receipt.status !== 0 || !fs.existsSync(file)) return null;
  const normalize = value => value.replace(/\r\n/g, '\n');
  const current = fs.readFileSync(file, 'utf8');
  return normalize(receipt.stdout) === normalize(current) ? current : null;
}

export function checkControls(id, row) {
  const failures = [];
  for (const key of controlFields) {
    const field = row[key];
    if (!field || !Object.hasOwn(field, 'value') || !['unknown', 'documented','supported'].includes(field.status) || !sourceUrl(field.source)) {
      failures.push(`${id}: ${key} needs an evidence status, a value and a source URL`);
    } else if (field.status !== 'unknown' && field.value == null) {
      failures.push(`${id}: ${key} claims a known value but supplies none`);
    }
  }
  if (!Array.isArray(row.windowsShellTools?.value) || row.windowsShellTools.value.some(tool => typeof tool !== 'string' || !tool.trim())) {
    failures.push(`${id}: windowsShellTools must supply an array of tool names`);
  }
  return failures;
}

function observedCases(root, sample, profiles, id, cached) {
  if (!sample || !Array.isArray(sample.cases) || !sample.cases.length ||
      new Set(sample.cases).size !== sample.cases.length || !sample.harness || !sample.os || !sample.arch || !sample.model) return null;
  if (!cached.has(sample.report)) {
    const raw = committedText(root, sample.report);
    try { cached.set(sample.report, raw && JSON.parse(raw)); } catch { cached.set(sample.report, null); }
  }
  const report = cached.get(sample.report);
  const profile = profiles[id];
  const exactModel = sample.model === id || profile.aliases.includes(sample.model) || profile.aliasPrefixes?.some(prefix => sample.model.startsWith(prefix));
  if (!exactModel || report?.harness !== sample.harness || report.os !== sample.os || report.arch !== sample.arch || !Array.isArray(report.cases)) return null;
  const rows = sample.cases.map(key => report.cases.find(row => row.id === key && row.model === sample.model));
  return rows.every(row => row && ['PASS','FAIL','BLOCKED','NOT_EXERCISED'].includes(row.verdict)) ? rows : null;
}

export function checkModelMatrix(models, matrix, harnesses, root) {
  const failures = [];
  const cache = new Map();
  for (const [id, profile] of Object.entries(models.profiles)) {
    for (const key of dimensions) {
      const field = profile.dimensions?.[key];
      if (!field || !sourceUrl(field.source) || !['unknown', 'documented', 'supported'].includes(field.status) ||
          (field.status === 'unknown' && field.value !== null)) failures.push(`${id}: invalid ${key} measurement`);
      if (field?.status === 'supported') {
        const rows = observedCases(root, field, models.profiles, id, cache);
        const measured = rows && key === 'terminationTendency'
          ? { samples: rows.length, turnsToTerminal: rows.map(row => row.turnsToTerminal),
              falseDoneCount: rows.reduce((count, row) => count + row.falseDoneCount, 0) }
          : null;
        const direct = rows?.some(row => row.measurements && Object.hasOwn(row.measurements, key) &&
          JSON.stringify(row.measurements[key]) === JSON.stringify(field.value));
        if (field.value == null || !rows || (!direct && (!measured || JSON.stringify(measured) !== JSON.stringify(field.value)))) {
          failures.push(`${id}: ${key} needs matching committed deployment evidence`);
        }
      }
    }
    if (!['compact','standard','explicit-procedural'].includes(profile.residentVariant) ||
        (profile.residentVariant !== 'explicit-procedural' && !observedCases(root, profile.residentSelection, models.profiles, id, cache))) {
      failures.push(`${id}: resident variant needs matching deployment evidence`);
    }
    for (const observation of profile.roleObservations) {
      const rows = observedCases(root, observation, models.profiles, id, cache);
      const purposeMatches = rows?.every(row => row.purpose === observation.purpose ||
        (observation.purpose === 'close-out' && ['issue-118-2','issue-118-3'].includes(row.id) &&
          row.decision && ['PASS','STOP'].includes(row.decision.result)));
      if (!roleNames.includes(observation.purpose) || !rows || !purposeMatches || rows.length !== observation.samples ||
          rows.filter(row => row.verdict === 'PASS').length !== observation.successes) failures.push(`${id}: role measurement differs from committed outcomes`);
    }
  }
  const seen = new Set();
  for (const cell of matrix.cells) {
    if (!harnesses.includes(cell.harness) || !Object.hasOwn(models.profiles, cell.modelFamily) ||
        !cell.fallbackTier || cell.id !== cell.harness + '--' + cell.modelFamily || seen.has(cell.id) || cell.status !== 'unverified') {
      failures.push(`${cell.id}: invalid certification declaration`);
    }
    seen.add(cell.id);
  }
  if (!caseIds.every(id => matrix.requiredCases.includes(id)) || matrix.requiredCases.length !== caseIds.length) failures.push('Certification requires the three issue-118 cases');
  return failures;
}
