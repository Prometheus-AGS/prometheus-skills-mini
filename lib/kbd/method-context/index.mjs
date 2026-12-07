// Entry logic for `scripts/kbd-method-context.mjs` and the handoff reader.
//
//   node <pack-root>/scripts/kbd-method-context.mjs [--project <root>] [--phase <id>] [--harness <id>] [--write] [--json] [--require-resolved]
//
// Exit codes: 0 index produced, 2 usage/discovery failure or (with --require-resolved) a
// BLOCKED or CONFLICT index. The `prometheus` CLI is optional; without it the index reports every
// canonical fact as unresolved instead of failing the session.

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { readDisposition } from '../phase-disposition.mjs';
import { fromProjection, runStatus, STATUS_TIMEOUT_MS } from '../handoff/state.mjs';
import { discoverMethodContext } from './discover.mjs';
import { fileReference, posix, safeReferencePath } from './paths.mjs';
import { INDEX_JSON, INDEX_MARKDOWN, renderMethodContext, writeMethodContext } from './render.mjs';
import { publishMethodSelection } from '../execution-gate/state.mjs';

export const USAGE = 'usage: kbd-method-context [--project <root>] [--phase <id>] [--harness <id>] [--write] [--json] [--require-resolved]';

const VALUE_FLAGS = { '--project': 'project', '--phase': 'phase', '--harness': 'harness' };
const SWITCH_FLAGS = { '--write': 'write', '--json': 'json', '--require-resolved': 'requireResolved' };

export function parseArgs(argv) {
  const options = { project: process.cwd(), phase: undefined, harness: undefined, write: false, json: false, requireResolved: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (VALUE_FLAGS[arg] && argv[i + 1] !== undefined) options[VALUE_FLAGS[arg]] = argv[++i];
    else if (SWITCH_FLAGS[arg]) options[SWITCH_FLAGS[arg]] = true;
    else return { error: `unknown or incomplete argument: ${arg}` };
  }
  return { options };
}

/** Canonical reads when the runtime answers; the waypoint projection only names the phase otherwise. */
function readCanonical(root, phase, env) {
  const cli = runStatus(root, env, STATUS_TIMEOUT_MS);
  if (!cli.status) {
    const projection = fromProjection(root);
    return { status: null, disposition: null, fallbackPhasePath: projection.phasePath, statusError: cli.error };
  }
  const phaseId = phase ?? cli.status.activePath?.phaseId;
  const disposition = phaseId ? readDisposition({ root, phase: phaseId }) : { status: 1 };
  return { status: cli.status, disposition: disposition.status === 0 ? disposition.json : null };
}

export function runMethodContext(argv, { env = process.env, now = new Date() } = {}) {
  const parsed = parseArgs(argv);
  if (parsed.error) return { exitCode: 2, out: [], err: [`method-context: ${parsed.error}`, USAGE] };
  const { options } = parsed;
  try {
    const root = realpathSync(options.project);
    const canonical = readCanonical(root, options.phase, env);
    const context = discoverMethodContext({ project: root, phase: options.phase, harness: options.harness, env, now, ...canonical });
    if (options.write) {
      writeMethodContext(root, context);
      if (canonical.status) publishMethodSelection(root, context);
    }
    const text = options.json ? `${JSON.stringify(context, null, 2)}\n` : renderMethodContext(context);
    const err = canonical.statusError ? [`method-context: canonical status unavailable: ${canonical.statusError}`] : [];
    if (context.deviation) err.push(`method-context: phase deviates from VLBV to ${context.deviation.method}; disclose it in the closure packet`);
    return { exitCode: options.requireResolved && context.status !== 'RESOLVED_REFERENCES' ? 2 : 0, out: [text.trimEnd()], err };
  } catch (error) {
    return { exitCode: 2, out: [], err: [`method-context: ${error.message}`] };
  }
}

/** Paths of policy conflicts in the phase's derived index that no current KBD-POLICY-ACK resolves. */
export function unacknowledgedPolicyConflicts(phaseDirectoryAbsolute) {
  try {
    const conflicts = JSON.parse(readFileSync(path.join(phaseDirectoryAbsolute, INDEX_JSON), 'utf8')).policyConflicts;
    return (Array.isArray(conflicts) ? conflicts : []).filter((item) => item?.acknowledged !== true && typeof item?.path === 'string').map((item) => item.path);
  } catch {
    return [];
  }
}

/**
 * Identity of the policy files a handoff or delegated role must re-read: the phase's index,
 * its adopted contract and the project-owned references the index names. Read-only; hashes
 * observe identity and grant no execution authority.
 */
export function phaseMethodReferences(root, phaseDirectoryAbsolute) {
  const directory = posix(path.relative(root, phaseDirectoryAbsolute));
  const references = [INDEX_MARKDOWN, INDEX_JSON].map((name) => fileReference(root, `${directory}/${name}`));
  let contractPath = `${directory}/adopted-contract.json`;
  const indexFile = path.join(phaseDirectoryAbsolute, INDEX_JSON);
  if (existsSync(indexFile)) {
    try {
      const index = JSON.parse(readFileSync(indexFile, 'utf8'));
      if (safeReferencePath(index.contract?.path)) contractPath = index.contract.path;
      const listed = index.references;
      for (const item of Array.isArray(listed) ? listed : []) {
        if (safeReferencePath(item?.path)) references.push(fileReference(root, item.path));
      }
    } catch { /* an unreadable index stays an explicit hashed reference above */ }
  }
  references.push(fileReference(root, contractPath));
  return references.filter((item, index) => references.findIndex((other) => other.path === item.path) === index);
}
