# Proposal

## Why

A KBD session can observe a failed B4 scenario or reach an owner approval and still be told to take another turn. The owner needs a durable record of what happened, who acts next and which decision will allow work to resume. [Issue #118, evidence and §1](https://github.com/Prometheus-AGS/prometheus-skills-mini/issues/118)

## What Changes

- **BREAKING** for callers that treat every result other than `PASS` as permission to continue. Only `CONTINUE` requests another turn. `STOP` ends the session with exactly one reason from `FAIL`, `BLOCKED`, `AWAITING_OWNER` or `BUDGET`, and names the owner decision.
- Record verdicts through CLI flags and print canonical readiness before ending the turn. Native goals, queues, Stop hooks and plain sessions consume the same decision on every model. [Provider and model independence addendum](https://github.com/Prometheus-AGS/prometheus-skills-mini/issues/118#issuecomment-7481021720)
- Preserve the first B4 observation. A mismatched oracle records `FAIL`. A failed build records `BLOCKED` for every dependent scenario. Only independent owner authority can admit a later B5 repair.
- Bound waits for running jobs and adopt a first-run failure budget. Retain the first-run count in phase reflection so the owner can choose future phase sizes.

## Capabilities

### New Capabilities

- `goal-terminal-states` defines the session result, its evidence, and the handoff to the owner.

### Modified Capabilities

None.

## Impact

The change affects the goal checker and its consumers, verdict recording for legacy and native scenario-admission contracts, B5 authorization, and reflection. The repair-wording correction is confined to line 34 of `skills/kbd-goal/SKILL.md`. Phase closure stays with the existing evaluator. Behavioral acceptance uses issue scenarios 2 and 3 once at the end of implementation.
