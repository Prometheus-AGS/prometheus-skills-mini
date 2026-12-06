import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fixture } from '../../skills/agent-team-creator/tests/fixture.mjs';

// Exercise the copied Mini CLI as a new process for every request. Only the
// disposable project is visible as a home or tool lookup directory.
function isolatedCli(t) {
  const f = fixture();
  t.after(f.close);
  const env = { HOME: f.root, USERPROFILE: f.root, PATH: f.root };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  return { state: f.state, call: (command, input) => f.call(command, input, 0, env) };
}

test('simple operator goal works from a copied CLI without a story or Throughline', t => {
  const { call, state } = isolatedCli(t);
  const guide = call('guide', {
    id: 'glossary', outcome: 'Correct the unit label in the glossary',
    complexity: 'simple', areas: ['code'], deliverables: ['glossary.md'],
    budget: 'economy', review: false, harness: 'codex', scope: 'project',
    ownership: { implementer: ['glossary.md'] },
  });
  assert.equal(guide.ready, true);
  assert.deepEqual(guide.team.roles.map(role => role.id), ['implementer']);
  assert.deepEqual(guide.team.roles[0].owns, ['glossary.md']);
  assert.equal(fs.existsSync(state), false);
});

test('a stored v1 manifest can resume and select a declared route offline', t => {
  const { call, state } = isolatedCli(t);
  const team = {
    schemaVersion: 1, id: 'glossary', outcome: 'Correct the glossary', scope: 'project', harness: 'codex',
    roles: [{ id: 'writer', description: 'Maintain terms', prompt: 'Correct the unit label.',
      skills: [], owns: ['glossary.md'], inputs: ['Approved wording'], outputs: ['Patch'], dependsOn: [] }],
  };
  const legacy = { schemaVersion: 1, revision: 0, team, tasks: [], handoffs: [], outbox: [], events: [] };
  fs.writeFileSync(state, JSON.stringify(legacy));
  const before = fs.readFileSync(state);
  const resumed = call('status', { state });
  assert.equal(resumed.revision, 0);
  assert.equal(resumed.team.roles[0].id, 'writer');
  const selected = call('models-select', {
    team: resumed.team, roleId: 'writer',
    taskPolicy: { model: 'local-glossary' },
    catalog: { availableModels: ['local-glossary'] },
  });
  assert.equal(selected.selected.id, 'local-glossary');
  assert.equal(selected.selected.provenance.availabilityBasis, 'operator-declared');
  assert.equal(selected.selected.provenance.discovery, null);
  assert.deepEqual(fs.readFileSync(state), before);
  assert.equal(fs.existsSync(path.join(path.dirname(state), '.kbd-orchestrator')), false);
});

test('Mini carries the frozen Full decision corpus byte for byte', () => {
  const base = new URL('../../evals/staged-agent-team-lifecycle/', import.meta.url);
  const pin = JSON.parse(fs.readFileSync(new URL('PIN.json', base), 'utf8'));
  const manifest = fs.readFileSync(new URL('v1/SHA256SUMS', base));
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  assert.equal(digest(manifest), pin.manifestSha256);
  for (const entry of manifest.toString('utf8').trimEnd().split('\n')) {
    const [expected, name] = entry.split('  ');
    assert.equal(digest(fs.readFileSync(new URL('v1/' + name, base))), expected, name);
  }
});
