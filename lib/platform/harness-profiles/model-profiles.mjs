import fs from 'node:fs';
import path from 'node:path';
import { PACK_ROOT } from './profiles.mjs';

export const DEFAULT_MODELS = path.join(PACK_ROOT, 'config', 'harnesses', 'model-profiles.json');
export const DEFAULT_CELLS = path.join(PACK_ROOT, 'config', 'harnesses', 'certification-cells.json');

export function loadModels(file = process.env.PROMETHEUS_MODEL_PROFILES || DEFAULT_MODELS) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function loadCells() {
  return JSON.parse(fs.readFileSync(DEFAULT_CELLS, 'utf8'));
}

/** Match supplied family keys or declared deployment aliases. Arbitrary gateway IDs need an explicit family. */
export function resolveModel(profiles, name) {
  if (typeof name !== 'string') return null;
  const key = name.trim().toLowerCase();
  for (const [id, profile] of Object.entries(profiles)) {
    if (id === key || profile.aliases.includes(key) || profile.aliasPrefixes?.some(prefix => key.startsWith(prefix))) {
      return { id, profile };
    }
  }
  return null;
}
