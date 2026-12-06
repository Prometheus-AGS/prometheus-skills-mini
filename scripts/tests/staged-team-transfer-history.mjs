import assert from 'node:assert/strict';

// Reconstruct the frozen checkpoint through committed CLI operations, including
// a previous, blocked labels attempt. A new CLI process reads every revision.
export async function buildTransferHistory({ transfer, policy, call, request, read, savePolicy }) {
  const assignments = () => read().lifecycle.assignments;
  const tasks = () => read().tasks;
  for (let step = 1; step < transfer.revision; step++) {
    const changes = [];
    for (const target of transfer.tasks) {
      const current = assignments().find(a => a.id === target.id);
      const beforeDispatch = target.generation - (target.attempts - 1);
      if (current.generation >= beforeDispatch) continue;
      const finalChange = current.generation + 1 === beforeDispatch;
      const owner = finalChange ? target.owner : transfer.newOwner;
      const task = tasks().find(t => t.id === target.id);
      policy.workers.push({task: task.id, owner: task.owner, taskRevision: task.revision,
        harness: task.harness, fenced: true, receipt: 'fixture/undispatched-' + step,
        effectsComplete: true, effects: []});
      changes.push({id: task.id, owner, action:'reassign', reason:'Historical assignment review'});
    }
    if (!changes.length) {
      const current = assignments()[0];
      changes.push({id:current.id, owner:current.owner, action:'keep', reason:'Retain the accepted lineup at review'});
    }
    savePolicy();
    const result = await call('roster-apply', request('plan', changes));
    assert.equal(result.reasonCode, 'plan-reconciled', JSON.stringify(result));
  }
  assert.equal(read().lifecycle.revision, transfer.revision);
  for (const target of transfer.tasks) {
    const current = assignments().find(a => a.id === target.id);
    assert.equal(current.owner, target.owner);
    assert.equal(current.generation, target.generation - (target.attempts - 1));
    for (let attempt = 1; attempt <= target.attempts; attempt++) {
      const task = () => tasks().find(t => t.id === target.id);
      const binding = () => ({id:target.id, owner:target.owner, expectedTaskRevision:task().revision, generation:assignments().find(a => a.id === target.id).generation});
      if (attempt > 1) {
        policy.workers.push({task:target.id, owner:target.owner, taskRevision:task().revision, harness:task().harness,
          fenced:true, receipt:'fixture/previous-attempt-finished', effectsComplete:true, effects:[]});
        savePolicy();
      }
      const admitted = await call('roster-start', {expectedRevision:read().revision, task:binding()});
      assert.notEqual(admitted.decision, 'blocked', JSON.stringify(admitted));
      if (attempt < target.attempts) await call('task', {expectedRevision:read().revision, task:{
        ...binding(), action:'block', reason:'Previous receipt needs review', evidence:target.evidence,
      }});
    }
    const dispatched = read().events.filter(e => e.kind === 'roster.admitted' && e.detail.taskId === target.id);
    assert.equal(dispatched.length, target.attempts);
    assert.equal(assignments().find(a => a.id === target.id).generation, target.generation);
  }
}
