import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

// This owner can append only to its assigned fixture. Each acknowledgement
// identifies the same process and the count it has kept since dispatch.
export async function runSibling(destination, env) {
  const program = `
    const { appendFileSync } = require('node:fs');
    const input = require('node:readline').createInterface({ input: process.stdin });
    let count = 0;
    input.on('line', () => {
      const record = JSON.stringify({ pid: process.pid, count: ++count });
      appendFileSync(process.argv[1], record + '\\n');
      process.stdout.write(record + '\\n');
    });
  `;
  const child = spawn(process.execPath, ['--permission', '--allow-fs-write=' + destination,
    '-e', program, destination], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  const output = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const observed = [];
  async function advance() {
    child.stdin.write('advance\n');
    const result = await output.next();
    assert.equal(result.done, false, 'sibling exited during transfer');
    const receipt = JSON.parse(result.value);
    assert.deepEqual(receipt, { pid: child.pid, count: observed.length + 1 });
    observed.push(receipt);
    assert.deepEqual(readFileSync(destination, 'utf8').trim().split('\n').map(line => JSON.parse(line)), observed);
  }
  async function finish() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.stdin.end();
    await exited;
  }
  try { await advance(); } catch (error) { await finish(); throw error; }
  return { advance, finish };
}
