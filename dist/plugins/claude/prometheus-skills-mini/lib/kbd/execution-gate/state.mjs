import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { homeDir } from '../../platform/paths.mjs';
import { atomicWrite } from '../../platform/atomic-write.mjs';
import { activePhase, phaseDirectory } from '../reconcile-artifacts.mjs';
import { safeMethodName } from '../method-context/paths.mjs';
import { findKbdRoot } from '../project-root.mjs';

const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const modes = ['off', 'observe', 'enforce'];
function configuredMode(root, env, home) {
  const files = [path.join(root, '.prometheus', 'vlbv-gate'), path.join(home, '.prometheus', 'config', 'vlbv-gate')];
  const values = [env.PROMETHEUS_VLBV_GATE, ...files.map(file => {
    try { return read(file); } catch { return ''; }
  })];
  const value = values.find(value => value?.trim())?.trim().toLowerCase();
  return modes.includes(value) ? value : 'enforce';
}

function receiptPath(root, home) {
  const key = createHash('sha256').update(fs.realpathSync(root)).digest('hex');
  const config = path.resolve(home, '.prometheus', 'config', 'vlbv-method');
  // Write only into the operator's configuration tree, outside the project.
  let ancestor = config;
  while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const real = fs.realpathSync(ancestor);
  const relative = path.relative(fs.realpathSync(root), path.join(real, path.relative(ancestor, config)));
  if (!relative || !(relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative))) return null;
  return path.join(config, key + '.json');
}

// Only the canonical method reader calls this writer. A changed waypoint revision
// invalidates the receipt until method-context --write refreshes it.
export function publishMethodSelection(root, context, home = homeDir()) {
  const file = receiptPath(root, home);
  if (!file) return;
  if (context.methodSource !== 'signed-decision' || !context.deviation?.cadence || !context.deviation?.reason ||
      !safeMethodName(context.selectedMethod) || context.selectedMethod === 'VLBV' || context.blockers?.length) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return;
  }
  atomicWrite(file, JSON.stringify({ phase: context.phaseId, runId: context.runId,
    revision: context.sourceRevision, method: context.selectedMethod }));
}

function namedMethod(root, waypoint, phase, env, home) {
  if (env.PROMETHEUS_VLBV_METHOD_PHASE === phase && safeMethodName(env.PROMETHEUS_VLBV_METHOD) &&
      env.PROMETHEUS_VLBV_METHOD.toUpperCase() !== 'VLBV') return env.PROMETHEUS_VLBV_METHOD;
  const file = receiptPath(root, home);
  if (!file || !fs.existsSync(file)) return null;
  const saved = json(file);
  return saved.phase === phase && saved.runId === waypoint.runId && Number.isSafeInteger(saved.revision) &&
    saved.revision === waypoint.revision && safeMethodName(saved.method) ? saved.method : null;
}

export function resolveGateState({ projectDir, cwd, env = process.env, home = homeDir() } = {}) {
  const root = findKbdRoot(projectDir || cwd || process.cwd());
  if (!root) return { managed: false, mode: 'off' };
  const mode = configuredMode(root, env, home);
  const result = { managed: true, root, mode };
  if (mode === 'off') return result;
  try {
    const waypoint = json(path.join(root, '.kbd-orchestrator', 'current-waypoint.json'));
    const phase = activePhase(waypoint);
    if (!phase || !waypoint.runId) throw new Error('active phase or run unavailable');
    const phaseDir = phaseDirectory(root, phase);
    if (!fs.statSync(phaseDir).isDirectory()) throw new Error('phase directory unavailable');
    const state = waypoint.stageId || waypoint.lifecycle || waypoint.status;
    if (!state) throw new Error('phase state unavailable');
    const override = namedMethod(root, waypoint, phase, env, home);
    return { ...result, phase, phaseDir, state, runId: waypoint.runId, method: override, mode: override ? 'off' : mode };
  } catch {
    return { ...result, gap: 'Active phase state unavailable. Hook allowed the operation.' };
  }
}
