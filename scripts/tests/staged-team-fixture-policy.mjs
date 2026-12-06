export function fixturePolicy(project, transfer) {
  const budgets = {
    contextTokens: 128,
    outputTokens: 32,
    reasoningTokens: 16,
    seconds: 30,
    quota: 9,
    costMicros: 0,
    retries: 1,
  };
  const roleIds = ['writer-a', 'writer-b', 'writer-c'];
  const team = {
    schemaVersion: 1,
    id: 'pack',
    outcome: 'Normalize two independent receipt files',
    scope: 'project',
    harness: 'codex',
    roles: roleIds.map(id => ({
      id,
      description: 'Fixture writer',
      prompt: 'Process the assigned receipt only.',
      skills: [],
      owns: [],
      inputs: ['receipt'],
      outputs: ['normalized receipt'],
      dependsOn: [],
    })),
  };
  const policy = {
    schemaVersion: 1,
    teamId: team.id,
    project,
    localOnly: true,
    assignments: [],
    routes: [
      {
        id: 'fixture-local',
        modelRevision: 'fixture-v1',
        authorized: true,
        entitled: true,
        invocable: true,
        harness: 'codex',
        local: true,
        override: true,
        capabilities: ['read'],
        dataClasses: ['fixture'],
        deploymentContext: 4096,
        maxOutput: 1024,
        worstCaseCostMicros: 0,
        worstCaseSeconds: 12,
        worstCaseQuota: 1,
        observations: [],
      },
    ],
    skills: [],
    workers: [],
  };
  for (const t of transfer.tasks) {
    const budget = { ...budgets, quota: t.remainingQuota };
    policy.assignments.push({
      id: t.id,
      ceiling: budget,
      roles: roleIds.map(id => ({
        id,
        checkpoints: ['plan', 'execute'],
        brief: {
          id: t.id,
          owner: id,
          objective: 'Produce ' + t.id,
          question: 'What status belongs to this receipt?',
          harness: 'codex',
          inputs: ['source receipt'],
          outputs: [t.boundary],
          evidence: t.evidence,
          dependsOn: [],
          scope: [t.boundary],
          writeBoundaries: [t.boundary],
          allowedTools: ['read', 'write'],
          allowedEffects: ['local-output'],
          stopCondition: 'validated output',
          budget,
          skills: [],
          requirements: {
            capabilities: ['read'],
            dataClass: 'fixture',
            localOnly: true,
            override: true,
            profile: 'receipt-normalization',
          },
        },
      })),
    });
  }
  return { team, policy };
}
