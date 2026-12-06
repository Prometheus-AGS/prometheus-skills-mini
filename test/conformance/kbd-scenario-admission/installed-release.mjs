// Retain the documented release entry point. CI discovers this file without release inputs.
import assert from 'node:assert/strict';
import test from 'node:test';

if (process.env.NODE_TEST_CONTEXT && process.argv.length === 2) {
  test('the installed-release release driver refuses missing fixture inputs', async () => {
    await assert.rejects(import('../../../evals/conformance/kbd-scenario-admission/installed-release.mjs'), /use absolute paths/);
  });
} else {
  await import('../../../evals/conformance/kbd-scenario-admission/installed-release.mjs');
}
