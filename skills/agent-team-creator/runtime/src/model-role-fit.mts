import fs from 'node:fs';
import path from 'node:path';
import type { ModelPolicy, ObjectValue } from './types.mjs';

export const purposes = ['implement', 'boundary-verify', 'close-out', 'review'] as const;
export type ModelPurpose = typeof purposes[number];

type Observation = {
  purpose: string; harness: string; model: string; os: string; arch: string;
  successes: number; samples: number; report: string; cases: string[];
};
type Family = { lineage: string; aliases: string[]; aliasPrefixes?: string[]; roleObservations: Observation[] };
type Registry = Record<string, Family>;

export function roleProfiles(): Registry {
  const pack = process.env.PROMETHEUS_PACK_ROOT;
  const location = process.env.PROMETHEUS_MODEL_PROFILES ||
    (pack ? path.join(pack, 'config', 'harnesses', 'model-profiles.json') : new URL('../../../config/harnesses/model-profiles.json', import.meta.url));
  if (!fs.existsSync(location)) return {};
  const registry = JSON.parse(fs.readFileSync(location, 'utf8'));
  if (registry.schemaVersion !== 1 || !registry.profiles) throw Error('Invalid model profile registry');
  return registry.profiles;
}

function familyFor(registry: Registry, model: ObjectValue | undefined) {
  if (!model) return null;
  const name = String(model.family ?? model.catalogId ?? model.id).toLowerCase();
  for (const [id, profile] of Object.entries(registry)) {
    if (id === name || profile.aliases.includes(name) || profile.aliasPrefixes?.some(prefix => name.startsWith(prefix))) {
      return { id, lineage: profile.lineage, profile };
    }
  }
  // Independently installed skill copies can receive an explicit operator catalog mapping.
  return typeof model.family === 'string' && typeof model.lineage === 'string'
    ? { id: model.family, lineage: model.lineage, profile: null } : null;
}

export function roleFit(registry: Registry, model: ObjectValue, policy: ModelPolicy, harness: string, maker?: ObjectValue) {
  const family = familyFor(registry, model);
  const makerFamily = familyFor(registry, maker ?? (policy.makerModel ? { id: policy.makerModel } : undefined));
  const nativeHarness = ({ claude: 'claude-code', kimi: 'kimi-code', minimax: 'minimax-code' } as Record<string,string>)[harness] ?? harness;
  const actual = String(model.catalogId ?? model.id);
  const observations = (family?.profile?.roleObservations ?? []).filter(row =>
    row.purpose === policy.purpose && row.harness === nativeHarness && row.model === actual &&
    row.os === process.platform && row.arch === process.arch && row.report && row.cases?.length &&
    Number.isSafeInteger(row.samples) && row.samples > 0 && Number.isSafeInteger(row.successes) &&
    row.successes >= 0 && row.successes <= row.samples);
  const successes = observations.reduce((sum, row) => sum + row.successes, 0);
  const samples = observations.reduce((sum, row) => sum + row.samples, 0);
  const checker = policy.purpose === 'boundary-verify' || policy.purpose === 'review';
  const separation = !checker || !policy.makerModel ? 'not-requested' :
    !makerFamily || !family ? 'unknown' : makerFamily.lineage === family.lineage ? 'same-family' : 'different-family';
  return { family: family?.id ?? null, lineage: family?.lineage ?? null, makerFamily: makerFamily?.id ?? null,
    separation, score: samples ? successes / samples : null, samples, evidence: observations.map(row => row.report) };
}

export type RoleFit = ReturnType<typeof roleFit>;

export function compareRoleFit(a?: RoleFit, b?: RoleFit) {
  const independent = (fit?: RoleFit) => Number(fit?.separation === 'different-family');
  return independent(b) - independent(a) || (b?.score ?? -1) - (a?.score ?? -1);
}
