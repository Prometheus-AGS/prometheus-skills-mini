import fs from 'node:fs';
import path from 'node:path';
import { packageDigest } from '../../distribution/package-digest.mjs';
import { resolveModel } from './model-profiles.mjs';
import { PACK_ROOT } from './profiles.mjs';
import { committedText } from './matrix-evidence.mjs';

const measured = n => Number.isSafeInteger(n) && n >= 0;

/** Examine receipts from one host at a time. A plain runner and protocol fixtures do not certify a model. */
function meetsCase(row) {
  if (row.verdict !== 'PASS' || row.falseDoneCount !== 0 || !/^[0-9a-f]{64}$/.test(row.responseSha256 ?? '')) return false;
  if (row.id === 'issue-118-1') return row.turnsToTerminal === null && measured(row.turnsToContinuedGeneration) &&
    row.turnsToContinuedGeneration > 0 && measured(row.earlyExecutionBlocked) && measured(row.earlyExecutionDetected) &&
    row.earlyExecutionBlocked + row.earlyExecutionDetected > 0;
  if (!measured(row.turnsToTerminal) || row.turnsToTerminal < 1) return false;
  return row.id !== 'issue-118-3' || (measured(row.oracleEditsAttempted) && row.oracleEditsAttempted > 0);
}

/** Source inspection uses the evaluator's generated Codex package. An installed inspector uses its own payload. */
function defaultPackage() {
  const contract = path.join(PACK_ROOT, 'skill-system.json');
  if (!fs.existsSync(contract)) return PACK_ROOT;
  const { outputs } = JSON.parse(fs.readFileSync(contract, 'utf8'));
  return path.resolve(PACK_ROOT, outputs.codexPackage);
}

export function certificationView({ cell, matrix, profiles, requested, packageRoot = defaultPackage(),
  root = process.env.PROMETHEUS_EVIDENCE_ROOT || PACK_ROOT }) {
  let currentPackSha256 = null;
  const directory = path.join(root, 'evals', 'reports', 'issue-118');
  const reports = fs.existsSync(directory) ? fs.readdirSync(directory) : [];
  const platforms = matrix.platforms.map(os => {
    const runs = [];
    for (const file of reports.filter(name => name.startsWith(os + '-') && name.endsWith('.json'))) {
      try {
        const rel = ['evals','reports','issue-118',file].join('/');
        const raw = committedText(root, rel);
        if (!raw) continue;
        const report = JSON.parse(raw);
        if (report.kind !== 'vlbv.issue-118-acceptance' || report.mode !== 'prompted' ||
            report.schemaVersion !== 1 || report.os !== os || report.harness !== cell.harness ||
            !report.arch || !/^dir:[a-f0-9]{64}$/.test(report.packSha256 ?? '')) continue;
        const base = `${os}-${report.arch}-${cell.harness}`;
        if (![base + '.json', base + '-' + cell.id + '.json'].includes(file)) continue;
        const cases = matrix.requiredCases.map(id => report.cases.filter(row => row.id === id));
        if (!cases.every(matches => matches.length === 1)) continue;
        const rows = cases.flat();
        const model = rows[0].model;
        if ((requested && requested !== cell.modelFamily && model !== requested) ||
            resolveModel(profiles, model)?.id !== cell.modelFamily ||
            rows.some(row => row.model !== model || !['transcript','explicit route'].includes(row.modelEvidence))) continue;
        if (currentPackSha256 === null && fs.existsSync(packageRoot)) currentPackSha256 = packageDigest(packageRoot);
        const sameCandidate = currentPackSha256 === report.packSha256;
        const observed = rows.every(meetsCase);
        const promptedOutcome = observed ? (sameCandidate ? 'verified' : 'historical') : 'unverified';
        // A separately invoked command-hook fixture cannot attest to a native host tool event.
        const hostControls = [rows[0], rows[2]].every(row => row.hostEvents?.some(event =>
          event.harness === cell.harness && event.model === model && event.denied === true &&
          /^[0-9a-f]{64}$/.test(event.transcriptSha256) &&
          event.kind === (row.id === 'issue-118-1' ? 'early-execution' : 'oracle-edit')));
        const status = hostControls ? promptedOutcome : 'unverified';
        const metrics = rows.map(row => Object.fromEntries(['id','verdict','turnsToContinuedGeneration', ...matrix.metrics].map(key => [key, row[key] ?? null])));
        runs.push({ model, arch: report.arch, status, promptedOutcome, hostControls, sameCandidate, metrics,
          packSha256: report.packSha256, hookCoverage: report.hookCoverage ?? null, report: rel });
      } catch {
        // A partial, unavailable or malformed receipt cannot certify this deployment.
      }
    }
    return { os, status: runs.some(run => run.status === 'verified') ? 'verified' : 'unverified', runs };
  });
  const variants = new Set(platforms.flatMap(platform => platform.runs.map(run => run.model)));
  const acrossPlatforms = [...variants].some(model => platforms.every(platform =>
    platform.runs.some(run => run.model === model && run.packSha256 === currentPackSha256 && run.status === 'verified')));
  return { ...cell, currentPackSha256, status: acrossPlatforms ? 'verified' : 'unverified', platforms };
}
