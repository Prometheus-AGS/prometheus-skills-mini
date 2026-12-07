// Cheap local edit decision. The item recorder separately reads the canonical binding.
import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite } from '../platform/atomic-write.mjs';
import { isDigest, sha256 } from './item-contract.mjs';
import { oracleEntries } from './oracle-contract.mjs';
import { phaseDirectory } from './reconcile-artifacts.mjs';

const marker = 'oracle-binding.json';

export function projectOracleBinding(snapshots, contract, digest) {
  const { phaseId, runId } = contract.identity;
  for (const file of snapshots) {
    atomicWrite(path.join(path.dirname(file), marker), JSON.stringify({ phaseId, runId, contractDigest: digest }) + '\n');
  }
}

function editPaths(toolName, input) {
  const tool = String(toolName).split('.').at(-1).toLowerCase();
  if (['apply_patch', 'applypatch'].includes(tool)) {
    const patch = typeof input === 'string' ? input : input?.patch ?? input?.patchText ?? input?.command ?? input?.input ?? '';
    return [...String(patch).matchAll(/^\*\*\* (?:Update File|Delete File|Add File|Move to): ([^\r\n]+)\r?$/gm)].map(match => match[1]);
  }
  if (!['edit', 'write', 'multiedit', 'write_file', 'replace', 'edit_file', 'create_file'].includes(tool)) return [];
  return [input?.file_path ?? input?.filePath ?? input?.path ?? input?.target_file].filter(name => typeof name === 'string');
}

function identity(file) {
  let target = path.resolve(file);
  // An Edit tool may use a symlinked or differently cased parent.
  const tail = [];
  while (!fs.existsSync(target) && path.dirname(target) !== target) {
    tail.unshift(path.basename(target));
    target = path.dirname(target);
  }
  return path.join(fs.realpathSync.native(target), ...tail);
}

export function protectedOracleEdit({ root, phase, runId, input, toolName, cwd, phaseDir, contractDigest }) {
  const names = editPaths(toolName, input);
  if (!names.length) return null;
  const dir = path.join(phaseDir ?? phaseDirectory(root, phase), 'adopted');
  const pointer = path.join(dir, marker);
  const paths = names.map(name => identity(path.resolve(cwd ?? root, name)));
  if (paths.some(file => file === identity(pointer))) return 'oracle binding projection is written by contract adoption';
  if (!contractDigest && !fs.existsSync(pointer)) return null;
  let digest = contractDigest;
  if (!digest) {
    const saved = JSON.parse(fs.readFileSync(pointer, 'utf8'));
    if (saved.phaseId !== phase || saved.runId !== runId) return null;
    digest = saved.contractDigest;
  }
  if (!isDigest(digest)) throw new Error('invalid adopted oracle binding digest');
  const file = path.join(dir, digest + '.json');
  const bytes = fs.readFileSync(file);
  if (sha256(bytes) !== digest) throw new Error('adopted oracle snapshot digest mismatch');
  const snapshot = JSON.parse(bytes);
  if (snapshot.identity?.phaseId !== phase || snapshot.identity?.runId !== runId) throw new Error('adopted oracle snapshot identity mismatch');
  const protectedPaths = [file, ...snapshot.scenarioMatrix.flatMap(s => [
    ...oracleEntries(s).map(([name]) => name),
    ...Object.keys(snapshot.scenarioAdmission?.scenarios?.[s.id]?.checker?.runtimeInputs ?? {}),
  ]).map(name => path.resolve(root, name))];
  const frozen = protectedPaths.find(name => paths.includes(identity(name)));
  return frozen ? `adopted oracle ${path.relative(root, frozen)} is frozen; stage replacement files and adopt a signed contract amendment` : null;
}
