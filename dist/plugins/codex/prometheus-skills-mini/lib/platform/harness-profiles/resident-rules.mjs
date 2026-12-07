import { loadModels, resolveModel } from './model-profiles.mjs';
import { loadCapabilities, resolveProfile } from './profiles.mjs';

// All renderings include the same boundary, owner and verdict terms.
const clauses = [
  ['Agree the scenarios and freeze their oracles before generation.', 'Record the expected rejection for each negative control.'],
  ['Generate the full increment without executing it.', 'Defer tests, builds, lint and type checks. Continue with static reading and editor diagnostics.'],
  ['At B4, run the boundary packet once.', 'Use the pack runner and retain its captured output.'],
  ['Record PASS, FAIL, BLOCKED or NOT_EXERCISED for each scenario.', 'An unexercised scenario prevents a successful close.'],
  ["Stop when the next decision belongs to the owner. Only an independently authorized B5 repair may rerun affected scenarios.", 'Name the owner, pending decision and original evidence.'],
  ['Operator override follows the named method or signed KBD-METHOD decision.', 'Read the vlbv skill for the full procedure.'],
];

export function renderResidentRules(variant) {
  return clauses.map(([core, instruction], i) => {
    if (variant === 'compact') return core;
    if (variant === 'standard') return `- ${core} ${instruction}`;
    return `${i + 1}. ${core} ${instruction}`;
  }).join('\n');
}

export function selectResidentRules({ harness, model, gateMode, env = process.env }) {
  let family = null;
  let control = null;
  try {
    family = resolveModel(loadModels(env.PROMETHEUS_MODEL_PROFILES).profiles, model);
    control = resolveProfile(loadCapabilities(env.PROMETHEUS_HARNESS_PROFILES), harness);
  } catch {
    // Standalone skills and old installations may lack the data files.
  }
  const profile = family?.profile;
  const basis = profile?.residentSelection;
  const matches = Boolean(basis && basis.harness === control?.id && basis.model === model &&
    basis.os === process.platform && basis.arch === process.arch && basis.report && basis.cases?.length);
  const active = gateMode === 'enforce' && env.PROMETHEUS_VLBV_ADAPTER_ACTIVE === control?.id &&
    ['command-hook', 'plugin'].includes(control?.profile.toolBlocking?.value);
  let variant = 'explicit-procedural';
  if (matches && profile.residentVariant === 'standard') variant = 'standard';
  if (matches && active && profile.residentVariant === 'compact' &&
      profile.dimensions.residentContextChars.status === 'supported' &&
      control.profile.toolBlocking.status === 'supported') variant = 'compact';
  return { family: family?.id ?? null, variant, text: renderResidentRules(variant) };
}
