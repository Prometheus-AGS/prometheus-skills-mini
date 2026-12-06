import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { skillTarget } from '../../dist/plugins/codex/prometheus-skills-mini/skills/agent-team-creator/scripts/skills-discovery.mjs';

// The host fixture runs out of process and inspects only the temporary project.
const adapter = `
  import fs from 'node:fs';
  import path from 'node:path';
  const [,project,,harness,fresh] = process.argv.slice(2);
  const settings = JSON.parse(fs.readFileSync(path.join(project, 'fixture.json')));
  const manifest = path.join(project, settings.directory, 'receipt-label', 'SKILL.md');
  const skills = fs.existsSync(manifest) ? [{id:'receipt-label', path:manifest, scope:'project', enabled:true, ...settings.skill}] : [];
  console.log(JSON.stringify({project, harness, fresh:fresh === '--fresh', skills, ...settings.report}));
`;

test('pinned host discovery matches the exact enabled project skill for each configured target', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'mini-targets-')));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const project = path.join(root, 'project');
  const program = path.join(root, 'inventory.mjs');
  fs.mkdirSync(project);
  fs.writeFileSync(program, adapter, {mode:0o600});
  const sha256 = createHash('sha256').update(adapter).digest('hex');
  const targets = {claude:'.claude/skills', copilot:'.github/skills', kimi:'.kimi/skills',
    minimax:'.minimax/skills', opencode:'.opencode/skills', uar:'.agents/skills', deepseek:'.agents/skills'};
  for (const [harness, directory] of Object.entries(targets)) {
    const policy = {discoveryAdapters:[{harness, projectDirectory:directory, readOnly:true, executable:program, sha256}]};
    assert.throws(() => skillTarget(project, harness, 'receipt-label', {}), e=>e.reasonCode==='skill-unsupported');
    const target = skillTarget(project, harness, 'receipt-label', policy);
    assert.equal(target.directory, path.join(project, directory, 'receipt-label'));
    fs.mkdirSync(target.directory, {recursive:true});
    fs.writeFileSync(path.join(target.directory, 'SKILL.md'), 'inert fixture');
    const settings = path.join(project, 'fixture.json');
    fs.writeFileSync(settings, JSON.stringify({directory}));
    assert.equal(await target.discover(), true, harness);
    for (const wrong of [{skill:{path:path.join(root,'global','SKILL.md')}}, {skill:{scope:'global'}},
      {skill:{enabled:false}}, {skill:{id:'another'}}, {report:{fresh:false}},
      {report:{project:root}}, {report:{harness:'another'}}]) {
      fs.writeFileSync(settings, JSON.stringify({directory,...wrong}));
      assert.equal(await target.discover(), false, harness + ' ' + JSON.stringify(wrong));
    }
  }
});
