# Tasks

Use the existing acceptance workflow once, at the end. The examples and falsifiers in the [spec delta](specs/goal-terminal-states/spec.md) guide static review during implementation.

## 1. Bind the owner decisions and evidence

- [x] 1.1 Record the owner's running-job allowance, first-run failure counting rule and threshold, and independently attributable legacy B5 rule from [the design](design.md#approved-owner-decisions). Confirm the adopted values cover resume, a shared failed build, and the exact failure an owner can authorize.
- [x] 1.2 Add CLI verdict recording to the canonical entry points using scalar flags and evidence references. Document the invocation for both a legacy scenario and an enrolled native checker receipt. The writer must retain the original attempt, current binding and candidate, and the existing native evidence requirements.
- [x] 1.3 Derive each failed build's dependents from the adopted packet. Record a separate blocked verdict per dependent pointing to the original build receipt. Preserve valid independent receipts and expose the original first-run count in phase reflection.

## 2. Make the session decision portable

- [x] 2.1 Implement the common decision using current evidence, owner, remaining authorized action and recorded budget consumption. A fresh reader must recover the same result, one reason for a stop, and the exact owner decision after a handoff.
- [x] 2.2 Update the goal checker and its continuation instructions to print canonical readiness. Show how the native condition, queue, Stop hook and plain session end on either terminal result and continue only on explicit `CONTINUE`. Use a shared Node.js LTS ESM path and shell-independent arguments.
- [x] 2.3 Replace only the repair wording on line 34 of `skills/kbd-goal/SKILL.md` with the existing B5 route cited in the design. Confirm the resulting guidance hands the original failure to the owner before repair or promotion.
- [x] 2.4 Apply the chosen independent B5 proof at the authorization writer. Preserve native signed checks, scope and consumption. A caller-supplied authorizer name alone must leave zero usable grants for the failed session.

## 3. Exercise the completed behavior once

- [x] 3.1 Prepare only issue scenarios 2 and 3 in the existing `evals/vlbv-protocol` workflow. Declare the turn and failure budgets, frozen feature and step digests, expected control rejection pattern and actual entry points before execution. For scenario 2, place one failure within the first-run budget.
- [x] 3.2 At the end, run the two scenarios once per exercised environment through real process and filesystem boundaries. For scenario 2 retain the original B4 failure, `STOP FAIL`, owner choice, turn count and evidence of zero repair edits or reruns. For scenario 3 retain the `BLOCKED` or `FAIL` verdict, terminal result, before/after feature and step digests, captured output and recorded-pattern comparison.
- [x] 3.3 Publish the results in the existing local acceptance report. Identify the OS, shell, harness, model, turns to terminal state, any false completion or oracle edit, and the status of each unexercised combination. Claim platform or model coverage only for observed runs.

[Acceptance report and coverage](../../../evals/reports/goal-terminal-states/README.md)
