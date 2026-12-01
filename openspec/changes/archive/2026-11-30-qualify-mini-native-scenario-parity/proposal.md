# Proposal

## Why

Mini main at 2da7bb8 ships a Full 1.20.0 native writer. It cannot give the Full 1.21.0 decision when a user repairs one missing control and retains previously accepted evidence. Four open issues track this path and the evidence a maintainer needs to qualify Mini.

## What Changes

Consume Full 1.22.0 through Mini's Node entry points. This includes the scenario admission contract introduced in Full 1.21.0 and the signed focused-prerequisite recovery added in Full 1.22.0. Exercise installed scenario discovery, authoring, evidence submission and closure on a disposable project. Reconcile the portability repairs delivered in PRs #70, #83 and #108 with the specific failures in #63. Record a separate disposition for each acceptance case in #62, #63, #69 and #109.

## Capabilities

### New Capabilities

- `kbd-scenario-admission` covers native scenario decisions, evidence continuity and parity across Mini installation surfaces.

### Modified Capabilities

None.

## Impact

The runtime pin, Node KBD adapters, skills, generated plugins and Mini's versioned distribution are affected. Existing project phases keep their original mode. Real Windows execution is part of release qualification.
