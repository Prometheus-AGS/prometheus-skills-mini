import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const operation = process.argv[2];
const child = spawnSync(process.execPath, ['runner.mjs', operation], {encoding:'utf8', shell:false});
if (child.status !== 0) throw new Error(child.stderr || 'checksum-gated child did not complete');
const specification = fs.readFileSync('recovery.feature','utf8');
const expected = /^\s*Then the first physical starts are (\w+,\w+)$/m.exec(specification)?.[1];
if (!expected) throw new Error('missing independent expected start sequence');
const starts = fs.readFileSync(process.env.ORACLE,'utf8').trim().split('\n').map(row => JSON.parse(row).operation);
const matches = sequence => sequence.join(',') === expected;
const actual = starts.slice(0, 2);
if (!matches(actual)) throw new Error('physical starts violate the adopted order: ' + actual.join(','));
if (operation === 'case') {
  console.log('ACCEPT ordered physical starts');
} else if (operation === 'control' && !matches([...actual].reverse())) {
  console.log('REJECT reversed physical starts');
} else {
  throw new Error('the same comparator accepted the reversed start sequence');
}
