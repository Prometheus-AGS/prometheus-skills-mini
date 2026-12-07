import { loadCapabilities, profileIds, profileView, renderProfile, resolveProfile } from './profiles.mjs';

import { loadModels, loadCells, resolveModel } from './model-profiles.mjs';
import { certificationView } from './certification.mjs';
import { selectResidentRules } from './resident-rules.mjs';
import { resolveGateState } from '../../kbd/execution-gate/state.mjs';

/** The profile view (VLBV CR-23, FR-H7). Not a registered check: the check stream stays stable. */
export function printProfile(argv, write = line => process.stdout.write(line + '\n')) {
  let name, model = process.env.PROMETHEUS_MODEL, packageRoot, json = false, rules = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--rules') rules = true;
    else if (arg === '--model') {
      model = argv[++i];
      if (!model || model.startsWith('--')) throw new Error('--model needs a model name');
    } else if (arg === '--package-root') {
      packageRoot = argv[++i];
      if (!packageRoot || packageRoot.startsWith('--')) throw new Error('--package-root needs a directory');
    } else if (arg.startsWith('--') || name) throw new Error(`unrecognized argument: ${arg}`);
    else name = arg;
  }
  const capabilities = loadCapabilities();
  const resolved = resolveProfile(capabilities, name ?? process.env.PROMETHEUS_HARNESS);
  if (!resolved) throw new Error(`name a harness (${profileIds(capabilities).join(', ')})`);
  const view = profileView(resolved.id, resolved.profile);
  if (model || rules) {
    const models = loadModels();
    const matrix = loadCells();
    const family = resolveModel(models.profiles, model);
    const gate = resolveGateState({ projectDir: process.cwd() });
    const resident = selectResidentRules({ harness: resolved.id, model, gateMode: gate.gap ? 'off' : gate.mode });
    if (rules) {
      write(gate.method ? 'Selected verification method: ' + gate.method : resident.text);
      return 0;
    }
    view.model = { requested: model, family: family?.id ?? null, profile: family?.profile ?? null, residentVariant: resident.variant };
    const cell = matrix.cells.find(entry => entry.harness === resolved.id && entry.modelFamily === family?.id);
    view.certification = cell ? certificationView({ cell, matrix, profiles: models.profiles, requested: model, packageRoot }) :
      { status: 'unverified', fallbackTier: 'runner-and-output-comparison', platforms: [] };
  }
  if (json) write(JSON.stringify(view, null, 2));
  else {
    for (const line of renderProfile(resolved.id, resolved.profile)) write(line);
    if (view.model) {
      write('  model family: ' + (view.model.family ?? 'unknown') + ', resident guidance: ' + view.model.residentVariant);
      for (const [key, dimension] of Object.entries(view.model.profile?.dimensions ?? {})) {
        write('  ' + key + ': ' + dimension.status + (dimension.value == null ? '' : ' ' + JSON.stringify(dimension.value)));
      }
      write('  certification: ' + view.certification.status + ', fallback: ' + view.certification.fallbackTier);
      for (const platform of view.certification.platforms) {
        const historical = platform.runs.filter(run => run.status === 'historical').length;
        write('    ' + platform.os + ': ' + platform.status + (historical ? ' (' + historical + ' historical)' : ''));
      }
    }
  }
  return 0;
}
