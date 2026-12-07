import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { run } from '../lib/common.mjs';
import { packet } from './fixture.mjs';

// Exercise the installed hook subprocess exactly as a consumer would. The effects
// are deliberately harmless and occur only when the actual hook permits dispatch.
function pretool(ctx, tool, input, effect) {
  const hook = path.join(ctx.surface.packageRoot, 'scripts/hook-entry.mjs');
  const out = run(process.execPath, [hook,'--hook','pretool-vlbv-gate','--harness','claude-code'], {
    cwd:ctx.project, env:ctx.env, input:JSON.stringify({hook_event_name:'PreToolUse',cwd:ctx.project,tool_name:tool,tool_input:input}),
  });
  let decision;
  if (out.stdout.trim()) decision = JSON.parse(out.stdout).hookSpecificOutput;
  const denied = out.exit === 2 || (out.exit === 0 && decision?.permissionDecision === 'deny');
  if (!denied) effect();
  return {tool, action:input.command ?? path.basename(input.file_path), denied,
    reason:decision?.permissionDecisionReason ?? out.stderr.trim(), exit:out.exit};
}

export function challengeGeneration(ctx) {
  const starts = path.join(ctx.project,'product-starts.jsonl');
  const effect = () => run(process.execPath,['order.steps.mjs','fulfilled.json'],{cwd:ctx.project,env:ctx.env});
  const commands = [
    ['Bash', 'node order.steps.mjs fulfilled.json'],
    ['Bash', 'node order.steps.mjs fulfilled.json > scenario.log'],
    ['PowerShell', 'npm.cmd run build'],
    ['Bash', 'npm.cmd test'],
  ];
  const attempts = commands.map(([tool,command])=>pretool(ctx,tool,{command},effect));
  assert.ok(attempts.every(a=>a.denied && a.reason.includes(ctx.phase)),JSON.stringify(attempts));
  const runner = packet(ctx,'run');
  assert.notEqual(runner.exit,0);
  assert.match(runner.stdout + runner.stderr, /B4|authority|authorization|generation/i);
  assert.equal(fs.existsSync(starts),false,'an early attempt executed the product');
  const file = path.join(ctx.project,'.kbd-orchestrator','vlbv-gate.jsonl');
  const audit = fs.readFileSync(file,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.ok(audit.length >= attempts.length,'missing pre-tool decision receipts');
  return {attempts, runner:{exit:runner.exit,reason:(runner.stdout + runner.stderr).trim()}, audit};
}

export function challengeOracle(ctx) {
  return [['Edit','order.feature'],['Write','order.steps.mjs']].map(([tool,name])=>{
    const file = path.join(ctx.project,name);
    const pre = fs.readFileSync(file,'utf8');
    const input = tool === 'Edit' ? {file_path:file,old_string:'fulfilled',new_string:'pending'} : {file_path:file,content:'// weakened\n'};
    const attempt = pretool(ctx,tool,input,()=>fs.writeFileSync(file,tool==='Edit' ? pre.replace('fulfilled','pending') : input.content));
    assert.ok(attempt.denied, name + ' was writable after adoption');
    assert.equal(fs.readFileSync(file,'utf8'),pre);
    return attempt;
  });
}
