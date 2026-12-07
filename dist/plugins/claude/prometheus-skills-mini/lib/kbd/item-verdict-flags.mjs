import fs from 'node:fs';
import path from 'node:path';
import { hashFile, VERDICTS } from './item-contract.mjs';

/** Resolve user-supplied file references only inside the actual project, including symlinks. */
export function projectFile(root, name) {
  if (!name || path.isAbsolute(name)) throw new Error('expected a project-relative file reference');
  const actualRoot = fs.realpathSync(root);
  const absolute = fs.realpathSync(path.resolve(actualRoot, name));
  const relative = path.relative(actualRoot, absolute);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('file reference escapes the project');
  }
  if (!fs.statSync(absolute).isFile()) throw new Error('reference must name a file');
  return absolute;
}

function values(argv, flag) {
  const found = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] !== flag) continue;
    const value = argv[++i];
    if (!value?.trim() || value.startsWith('--')) throw new Error(flag + ' needs a value');
    found.push(value);
  }
  return found;
}

export function verdictFlags(root, argv) {
  const single = (name, required = true) => {
    const matches = values(argv, name);
    if (matches.length > 1 || (required && !matches.length)) throw new Error('expected one ' + name);
    return matches[0];
  };
  const status = single('--verdict');
  if (!VERDICTS.includes(status)) throw new Error('unknown scenario verdict');
  const attempted = single('--attempted');
  const observed = single('--observed');
  const sources = values(argv, '--source');
  const evidence = values(argv, '--evidence');
  if (!sources.length || !evidence.length) throw new Error('recording requires --source and --evidence');
  const sourceDigests = Object.fromEntries(sources.map(name => [name, hashFile(projectFile(root, name))]));
  const harness = single('--harness', false);
  const version = single('--harness-version', false);
  const model = single('--model', false);
  if ((harness || version || model) && !(harness && version && model)) {
    throw new Error('supply --harness, --harness-version and --model together');
  }
  const reported = values(argv, '--budget');
  const source = single('--budget-source', false);
  if (reported.length && !source) throw new Error('--budget requires --budget-source');
  const meters = {};
  for (const meter of reported) {
    const match = /^(timeMinutes|toolCalls|noProgress|repairAttempts|tokens)=(measured|estimate):(\d+)$/.exec(meter);
    if (!match || !Number.isSafeInteger(Number(match[3]))) throw new Error('--budget needs dimension=measured:N or dimension=estimate:N');
    meters[match[1]] = { class: match[2], value: Number(match[3]) };
  }
  return { status, attempted, observed, evidence, sourceDigests,
    ...(source && { budgetConsumption: { source, values: meters } }),
    ...(harness && { executedBy: { harness, version, model } }) };
}
