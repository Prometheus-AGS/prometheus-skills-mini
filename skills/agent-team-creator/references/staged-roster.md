# Operating a staged team

Use a single lead for sequential work. To opt into a staged roster, retain the existing project team manifest and initialize its local state. The CLI accepts a JSON file for each request.

```text
node <agent-team-creator>/scripts/cli.mjs status --input state.json
node <agent-team-creator>/scripts/cli.mjs roster-preview --input discovery-intent.json
node <agent-team-creator>/scripts/cli.mjs roster-apply --input discovery-intent.json
node <agent-team-creator>/scripts/cli.mjs roster-assess --input state.json
node <agent-team-creator>/scripts/cli.mjs roster-start --input assignment-start.json
```

Each intent names the project, state, checkpoint, goal, expected state and roster revisions, a unique intent ID and changes with reasons. An optional Origin Story carries its ID, revision, review status and freshness. A host-supplied policy outside the assignment workspace binds the exact team, project, briefs, routes, ceilings, skill reviews and worker observations. Set `PROMETHEUS_TEAM_AUTHORITY` in the trusted operator process. Protect the authority file, environment and team state from worker writes with the host's permissions.

Preview reads the existing roster. Apply records the accepted intent and returns a decision with evidence and recovery guidance. For an uncertain response, repeat the identical request. After a revision conflict, read the current state before preparing another intent. Supply worker-fence and effect readback evidence for an affected assignment. Its old generation cannot submit completion for the new owner. Unaffected assignments retain their own generation.

At dispatch, a required skill must match its approved digest in the project and be enabled in the selected harness. The Codex adapter checks the project path through native `skills/list`. A global copy, a stale digest and an undiscoverable project copy cannot satisfy admission. Other targets require their own verified discovery adapter. Project installation may expose a skill to other roles. The role binding records intended use and the host enforces actual access.

The canonical fixture corpus is under `evals/staged-agent-team-lifecycle/v1` in the Mini source checkout. The packaged integration proof uses a disposable project, a synthetic authority and a loopback skill upstream. It exercises the same CLI entry point as an installed role.
