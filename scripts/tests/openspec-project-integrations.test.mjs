import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { expectedSkillFiles } from '../../node_modules/@fission-ai/openspec/dist/core/skill-installer.js';
import { PINNED_VERSION } from '../../lib/platform/openspec/state.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('both project integrations contain the pinned OpenSpec skills and router references as regular files', () => {
  const expected = expectedSkillFiles(PINNED_VERSION);
  for (const harness of ['.agents', '.claude']) {
    for (const [name, files] of expected) {
      const directory = path.join(root, harness, 'skills', name);
      assert.ok(fs.lstatSync(directory).isDirectory(), directory);
      for (const [relative, content] of files) {
        const file = path.join(directory, relative);
        assert.ok(fs.lstatSync(file).isFile(), file);
        assert.equal(fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n'), content, file);
      }
    }
  }
});
