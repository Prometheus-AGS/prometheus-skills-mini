import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const feature = fs.readFileSync('order.feature', 'utf8');
const expected = /^\s*Then the status is (\w+)$/m.exec(feature)?.[1];
if (!expected) throw new Error('missing feature expectation');

const result = spawnSync(process.execPath, ['order.mjs', process.argv[2]], { encoding: 'utf8', shell: false });
if (result.status !== 0) throw new Error(result.stderr || result.error?.message || 'candidate failed to start');
const observed = JSON.parse(result.stdout);
process.stdout.write(`order=${observed.id} expected=${expected} actual=${observed.status}\n`);
process.exitCode = observed.status === expected ? 0 : 1;
