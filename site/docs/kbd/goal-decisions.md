---
title: End or continue a goal session
sidebar_label: Goal decisions
description: Record the terminal result of a KBD goal, recover its evidence, and hand a stopped session to the owner.
---

At the end of a goal turn, run the installed checker from the consumer project.
Replace the package root with the installed Mini directory and `orders` with the
active phase ID.

```text
node "<package-root>/scripts/kbd-goal-check.mjs" --phase orders --record
```

The first output line decides whether another turn may run. The next line
contains the decision and evidence. Exit status reports whether the command
succeeded. Copy the decision to the transcript before yielding the turn.

| First line | What happens next |
| --- | --- |
| `PASS` | End the session. Current evidence satisfies the required scenarios within the applicable budgets. |
| `CONTINUE` | Perform the one authorized action named in the decision. |
| `STOP FAIL` | Retain the B4 mismatch. The owner chooses a scoped B5 repair or closes the goal unmet. |
| `STOP BLOCKED` | End the session and hand the missing prerequisite or unusable evidence to the named owner. |
| `STOP AWAITING_OWNER` | End the session with the specific decision the owner must make. |
| `STOP BUDGET` | Report the consumed allowance and outstanding work. The owner decides whether to extend it or close the goal unmet. |

A queue schedules a turn only on `CONTINUE`. A Stop hook permits exit on either
terminal result, and a native goal condition can consume the same output. In a
plain session, return the decision directly. A fresh reader can run the command
without `--record` to inspect current readiness. The phase directory retains
`goal-session.json` and terminal receipts in `evidence/goal-decisions/`.
[Phase completion](./completion-contract.md) has its own evaluator.

## Waiting for a job or an owner

For a running job, add `--job` and `--observation` to the recording command.
Each follow-up observation gets a unique `--check-id`. The default adopted
allowance ends after ten minutes or two follow-up checks, whichever comes
first. A handoff preserves both limits. A tighter phase allowance may stop the
wait earlier. A legacy contract without a stated allowance requires an owner
decision before polling. An exhausted wait leaves the job running.

When an approval is the only outstanding action, record it immediately. For
example, add `--awaiting-owner "Choose whether to withdraw the CSV export scenario"`
to the recording command. The named decision survives the end of the session.

## When B4 fails

Submit the original runner observation through the verdict CLI flags. The
default phase threshold is one first-run failure. The first mismatch already
ends the session. A second distinct first-run failure yields `STOP BUDGET` and
retains both observations. A failed prerequisite counts once even if it blocks
several scenarios. Replays, dependent blockers and B5 repairs add zero.
[Verdict recording procedure](/docs/catalog/skills/value-scenario-verify)

For legacy B5, an independent owner signs a single-use approval bound to the
project, run, phase, contract, failed attempt and affected repair. The session
ends before any repair edit or rerun. A signed decision to resume the goal
reevaluates current evidence and budgets. If the mismatch remains, the goal
stops again. [Owner decision commands](/docs/catalog/skills/kbd-goal-check) · [Legacy B5 signing procedure](https://github.com/Prometheus-AGS/prometheus-skills-mini/blob/main/skills/kbd-process-orchestrator/references/legacy-b5.md)

Issue 118 scenarios 2 and 3 reached `STOP FAIL` on their first turn in plain
CLI runs on macOS and Linux and in prompted Codex on macOS with
`gpt-6.2-astra`. Windows, individual shells, queue and hook integration, and
successful signed B5 consumption remain unverified for this change.
[Acceptance report](https://github.com/Prometheus-AGS/prometheus-skills-mini/blob/main/evals/reports/goal-terminal-states/README.md)

## During generation

An installed pre-tool gate can refuse an early scenario, build or test and name
the active phase. Continue the active generation task after the refusal. The
packaged item runner checks the authorization for the candidate and command
before dispatch. On a harness without pre-tool interception, preserve output
evidence when a command runs early.

Adopt the feature and step files by digest before generating the implementation.
The boundary runner records the positive case and its negative control. A PASS
requires the captured control to match its declared rejection. A control that
also accepts the bad case leaves the owner a decision about the oracle.

Inspect the capability and evidence profile for the actual harness and model
from the consumer project.

```text
node "<package-root>/scripts/kbd-profile.mjs" codex --model gpt-6.2-astra --json
```

The three acceptance cases passed in the plain CLI on macOS and Linux and in
six prompted harness/model combinations on macOS. Claude Code with Opus also
recorded two native plugin refusals during the turn, one for early execution
and one for editing the frozen feature. Windows acceptance and the Kimi and
MiniMax cells remain unverified.
[Issue 118 acceptance evidence](https://github.com/Prometheus-AGS/prometheus-skills-mini/blob/main/evals/reports/issue-118/README.md)
