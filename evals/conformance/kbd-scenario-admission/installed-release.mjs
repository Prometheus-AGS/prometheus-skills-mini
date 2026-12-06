// Exercise the pinned Full corpus with the installed Mini Node entry points.
// The native writer, checker processes, adopted expectations and signed journals are real.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { product } from '../../../lib/native-release/catalog.mjs';

const [full, pack, binary, legacy, output] = process.argv.slice(2);
for (const arg of [full, pack, binary, legacy, output]) assert.ok(path.isAbsolute(arg ?? ''), 'use absolute paths');
const revision = product('prometheus').ref;
const source = file => execFileSync('git', ['-C', full, 'show', revision + ':' + file], { encoding: 'utf8' });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mini-native-parity-')));
const write = (name, contents) => {
  const dest = path.join(scratch, name);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.writeFileSync(dest, contents, {flag:'wx',mode:0o600});
};
function substitute(input, from, to) {
  assert.equal(input.split(from).length, 2, 'expected exactly one adapter binding: ' + from);
  return input.replace(from, to);
}
assert.ok(!fs.existsSync(output), 'output must be a new directory');
fs.mkdirSync(output);
const corpus = 'shared/references/conformance/kbd-scenario-admission/v1/cases.json';
write(corpus, source(corpus));
const helpers = 'scripts/tests/lib/';
write(helpers+'kbd-validation-proof-fixture.mjs', source(helpers+'kbd-validation-proof-fixture.mjs'));
const adapter = helpers+'kbd-phase-closure-adapter.mjs';
let doc = source(adapter);
for (const [from,to] of [
  ["scripts: path.join(packageRoot, 'shared/scripts')","scripts: path.join(packageRoot, 'scripts')"],
  ["run('bash', [path.join(ctx.surface.scripts, 'kbd-scope-authority-template.sh')","run(process.execPath, [path.join(ctx.surface.scripts, 'kbd-scope-authority-template.mjs')"],
  ["const argv = [path.join(ctx.surface.scripts, 'kbd-contract-adopt.sh')","const argv = [path.join(ctx.surface.scripts, 'kbd-contract-adopt.mjs')"],
  ["return run('bash', argv, { cwd: ctx.project, env: ctx.env });\n    }\n    case 'edit-contract'","return run(process.execPath, argv, { cwd: ctx.project, env: ctx.env });\n    }\n    case 'edit-contract'"],
]) doc = substitute(doc,from,to);
write(adapter,doc);
const suites = ['continuity','proof','concurrency'];
for (const name of suites) {
  const rel = 'scripts/tests/kbd-scenario-'+name+'.integration.mjs';
  let script = source(rel);
  if (name === 'continuity') script = substitute(script,"path.join(pack,'shared/scripts/kbd-boundary-authorize.mjs')","path.join(pack,'scripts/kbd-boundary-authorize.mjs')");
  if (name === 'proof') script = substitute(script,"ctx.command('bash',[path.join(ctx.surface.scripts,'kbd-contract-adopt.sh')","ctx.command(suite.node,[path.join(ctx.surface.scripts,'kbd-contract-adopt.mjs')");
  write(rel,script);
}
for (const name of ['kbd-item-run','kbd-contract-adopt','kbd-scope-authority-template','kbd-boundary-authorize']) {
  assert.ok(fs.statSync(path.join(pack,'scripts',name+'.mjs')).isFile());
}
const results = {};
const versions = {mini:JSON.parse(fs.readFileSync(path.join(pack,'.claude-plugin','plugin.json'))).version,
  native:sha(fs.readFileSync(binary)), legacy:sha(fs.readFileSync(legacy)), corpus:sha(source(corpus)), full:revision};
const entry = p => fs.realpathSync(p);
const env = {...process.env, PATH:[path.dirname(entry(process.execPath)), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter)};
// All exercised production scripts resolve from pack. The old binary is used only in its own fresh fixture.
for (const name of suites) {
  const result = spawnSync(process.execPath,[path.join(scratch,'scripts/tests/kbd-scenario-'+name+'.integration.mjs'),
    '--binary',binary,'--pack',pack,'--output',path.join(output,name+'.json')],{env,encoding:'utf8',timeout:300000});
  results[name]={exit:result.status,error:result.error?.message ?? null};
  if (result.status !== 0) fs.writeFileSync(path.join(output,name+'.log'),result.stderr + result.stdout);
}
try {
  const {proofSuite} = await import(pathToFileURL(path.join(scratch,helpers,'kbd-validation-proof-fixture.mjs')));
  const suite = proofSuite({root:scratch,binary:legacy,scratch});
  const ctx = suite.make('old-writer');
  const id='OLD-001', control='negative', checker='measure';
  const commands=[{id:checker,kind:'scenario'},{id:control,kind:'negativeControl'}].map(row=>({...row,scenarioIds:[id],argv:[process.execPath,'--version']}));
  const contract=ctx.contract({scenarios:[ctx.scenario(id,'C1/T1',control)],commands});
  contract.scenarioAdmission={version:1,scenarios:{[id]:{startingCondition:'Existing saved input',priority:1,
    checker:{commandRef:checker,version:'1',executableSha256:sha(fs.readFileSync(process.execPath)),repairUid:65534,
      harnessKeyId:JSON.parse(fs.readFileSync(ctx.env.PROMETHEUS_DEVICE_KEY_FILE)).keyId,runtimeInputs:{}},
    predicate:{pointer:'/match',equals:true},controlCommandRef:control,controlPredicate:{pointer:'/match',equals:false},
    dependencies:['src.txt'],environmentPath:'src.txt',repairPath:'C1/T1'}}};
  const file=path.join(ctx.phaseDir,'adopted-contract.json');
  fs.writeFileSync(file,JSON.stringify(contract));
  const history=ctx.audit();
  const olderEnv={...ctx.env,PATH:[path.dirname(legacy),env.PATH].join(path.delimiter)};
  const rejected=ctx.command(process.execPath,[path.join(pack,'scripts/kbd-contract-adopt.mjs'),file],olderEnv);
  assert.equal(rejected.status,5,rejected.stderr);
  assert.match(rejected.stderr,/native readiness unavailable/);
  assert.equal(ctx.json(['phase','disposition','--id',ctx.phase,'--json']).binding,null);
  assert.deepEqual(ctx.audit(),history);
  results.mixedVersion={exit:0,adopterExit:rejected.status,bound:false,journalEventsAdded:0,reason:'native readiness unavailable'};
  await suite.cleanup();
} catch (error) { results.mixedVersion={exit:1,error:error.message}; }
fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({versions,results},null,2)+'\n');
console.log(JSON.stringify({versions,results}));
process.exitCode=Object.values(results).some(r=>r.exit!==0)?1:0;
