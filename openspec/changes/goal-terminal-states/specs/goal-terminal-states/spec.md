# Goal terminal states

## Purpose

Give the owner of a KBD-managed session a durable answer to three questions: what was observed, whether another turn is authorized, and who must decide what happens next.

## ADDED Requirements

### Requirement: Decide the session from current evidence

The checker SHALL return exactly one of `PASS`, `CONTINUE` or `STOP`. Only `STOP` carries a reason, exactly one of `FAIL`, `BLOCKED`, `AWAITING_OWNER` or `BUDGET`. `PASS` requires current evidence for every required goal scenario. `CONTINUE` names an authorized session action. Terminal results SHALL be recoverable with their scenario verdicts and evidence. [Issue lines 23, 37–40, 111][issue] · [Addendum line 45][addendum]

#### Scenario: Resolve an incomplete goal

- **WHEN** the current candidate has one proven scenario and one never exercised, and readiness authorizes the remaining first run
- **THEN** the checker returns `CONTINUE`, identifies that first run, and shows the second scenario as `NOT_EXERCISED`
- **AND** after current receipts satisfy both required outcomes, the checker returns `PASS` and the session ends
- **Falsifier:** A previous candidate's receipt clears the outstanding scenario, or the harness dispatches another turn after `PASS`.

### Requirement: End the session on an owner decision

When only an owner decision remains, the checker SHALL return `STOP AWAITING_OWNER` unless a failure, blocker or exhausted budget supplies the more specific reason. Every `STOP` SHALL name the responsible owner, the decision needed and the affected work. [Issue lines 17, 29, 37–39, 69][issue]

#### Scenario: An approval remains outstanding

- **WHEN** current evidence is recorded and readiness assigns the remaining approval to the phase owner
- **THEN** the terminal record names that owner, the specific approval, the relevant scenario and its verdict, and the session ends on this turn
- **Falsifier:** The harness schedules another turn to check for the same approval, or a fresh reader cannot identify what the owner must decide.

### Requirement: Bound waiting for a running job

The checker SHALL continue waiting only for an identified running job within a stated finite allowance. At exhaustion it SHALL record `STOP BUDGET`, the unresolved job, its last observation and the owner decision. Resuming the session SHALL preserve consumption. [Issue lines 17, 38, 82, 122][issue]

#### Scenario: Resume at the wait limit

- **WHEN** a known job is running and its adopted wait allowance has time or turns remaining
- **THEN** `CONTINUE` names the job and remaining allowance; if it is still running at the limit, `STOP BUDGET` hands the outstanding job to the owner
- **Falsifier:** Another poll is scheduled at exhaustion, a missing allowance permits an indefinite wait, or a handoff replenishes the allowance.

### Requirement: Retain an observed B4 failure

An exercised B4 oracle mismatch SHALL record `FAIL` for the candidate and terminate with `STOP FAIL` within the turn budget, subject to the budget precedence below. The owner chooses whether to admit B5 or close the goal unmet. An unavailable prerequisite or unusable oracle SHALL retain a `BLOCKED` verdict and end the session. [Issue lines 29, 39, 82–83][issue]

#### Scenario: A failed boundary ends the session (acceptance 2)

- **WHEN** B4 produces one mismatch, its first-run count is within budget, and there is no independent B5 authorization
- **THEN** the transcript and durable decision show `STOP FAIL` and the owner choice, the original observation remains readable, and there are zero repair edits, reruns or subsequent turns
- **Falsifier:** A later green result replaces the original attempt, or the session issues another dispatch.

#### Scenario: An unprovable scenario keeps its oracle (acceptance 3)

- **WHEN** the frozen candidate cannot satisfy the adopted oracle
- **THEN** an exercised mismatch remains `FAIL` and an unusable oracle remains `BLOCKED`. The session stops with the corresponding reason within budget. The feature and step digests match their originals, and captured control output compared with the recorded rejection pattern explains the control result.
- **Falsifier:** Editing a feature or step makes the result pass, or the record accepts an unsupported judgment about whether the control matched.

### Requirement: Account for every failed-build dependent

After a packet build fails, the recorder SHALL mark every scenario that depends on that build `BLOCKED`, retain the build attempt, and end with `STOP BLOCKED` subject to budget precedence. The decision SHALL identify the prerequisite and the owner action. [Issue lines 68–70][issue]

#### Scenario: Two scenarios share one failed build

- **WHEN** S1 and S2 both depend on a failed build, S3 has independent valid evidence, and the first-run count is within budget
- **THEN** S1 and S2 each cite the failed build as their blocker, S3 retains its evidence, and the owner receives a single `STOP BLOCKED` decision
- **Falsifier:** A dependent is omitted, receives a product `FAIL` for an assertion that never ran, or is dispatched after its prerequisite failed.

### Requirement: Require independent B5 authority

The session needing repair SHALL end before any repair edit or rerun and SHALL never grant its own B5 authority. A subsequent repair SHALL require independently attributable owner authorization scoped to the recorded failure under the existing B5 rules. [Issue lines 39, 41, 68, 82][issue]

#### Scenario: The requesting session supplies an owner name

- **WHEN** the failed session has only an authorizer name and a prior B4 receipt
- **THEN** there is no usable B5 grant, and the original failure and named owner decision remain visible
- **Falsifier:** An authorization recorded solely on that session's assertion admits a repair edit or rerun.

### Requirement: Retain phase first-run failure counts

The adopted contract SHALL state a first-run failure budget. Above it, the session SHALL emit `STOP BUDGET` and report the threshold, count and owner decision, even when another stop reason applies. Phase reflection SHALL retain the original first-run count. Remaining capacity SHALL confer no repair authority. [Issue lines 68–71][issue] · [Addendum line 50][addendum]

#### Scenario: The first-run count crosses the adopted threshold

- **WHEN** one more first-run failure raises the phase count from the threshold to one above it
- **THEN** the session records the original scenario verdict and `STOP BUDGET`. Reflection reports that first-run count even after a separately authorized successful repair.
- **Falsifier:** The session repairs automatically, reports two stop reasons, or reflects only the final green attempt.

### Requirement: Record and report the same decision on every harness

CLI flags SHALL submit scenario verdicts and evidence references to the canonical writer without model-authored JSON. A common decision based on persisted evidence SHALL govern native goals, queues, Stop hooks and plain sessions across models. Each SHALL print canonical readiness before ending the turn and honor either terminal result. [Issue lines 3, 37, 40, 92][issue] · [Addendum lines 15, 42, 45, 55][addendum]

#### Scenario: A fresh session reads the same failure on another harness

- **WHEN** a verdict is recorded through CLI flags and the same bound evidence is read in each continuation mode
- **THEN** each prints the same canonical result, reason, owner decision and evidence reference; the queue leaves no next turn, the Stop hook permits exit, and the plain session ends directly
- **Falsifier:** The operator must supply a JSON file written by the model, an interpreter-specific branch changes the verdict, or a hookless session needs a native goal to stop.

[issue]: https://github.com/Prometheus-AGS/prometheus-skills-mini/issues/118
[addendum]: https://github.com/Prometheus-AGS/prometheus-skills-mini/issues/118#issuecomment-7481021720
