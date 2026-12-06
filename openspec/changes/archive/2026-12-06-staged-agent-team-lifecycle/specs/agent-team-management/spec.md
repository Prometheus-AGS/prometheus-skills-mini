## ADDED Requirements

### Requirement: Discovery before planning
Mini SHALL retain an inspectable provisional team and its findings across restarts. Each discovery seat has an objective, question, owner, scope, inputs, evidence format, allowed effects, budget and stop condition. Discovery permits read-only research and writes to the seat's own findings.

#### Scenario: Operator goal without Throughline
- **WHEN** the operator provides a small sequential goal without an Origin Story or Analyze output
- **THEN** one lead can proceed and Plan can consume the goal and findings without a service.

#### Scenario: Reviewed, draft or stale story
- **WHEN** a versioned story is supplied
- **THEN** its identity, revision or digest and review status travel with the brief, stale input is identified, and existing permissions bound every seat.

### Requirement: Team reconciliation at Plan
Mini SHALL reconcile the provisional team with current evidence and approved capability slices, recording reasons for each retained, added, removed or reassigned seat and the resulting revision in the existing plan and handoff.

#### Scenario: Changed dependency
- **WHEN** new findings change the assignment order
- **THEN** Plan records the dependencies, one writer for each conflicting resource, evidence, route, time, context, output, retry and cost or quota limits.

### Requirement: Operator-directed live revision
Mini SHALL preview evidence-based team changes on demand or resume and apply an authorized intent under the existing writer with revision checking and replay protection.

#### Scenario: Uncertain effect during transfer
- **WHEN** a blocked assignment has an outstanding effect whose result is unknown
- **THEN** transfer waits for reconciliation, reports recovery, and preserves unaffected running work, evidence and counters.

#### Scenario: Replay or late worker
- **WHEN** an accepted change is replayed or an old worker submits a result
- **THEN** identical intent has its original outcome, conflicting or stale intent cannot publish or commit work, and scope, permission or budget increases use the existing amendment path.

### Requirement: Assignment-specific route selection
Mini SHALL recompute route fit at each checkpoint from configured and authorized candidates, enforce data and harness policy and effective deployment limits before ranking, and record provenance, confidence, eligible fallback and rejection reasons.

#### Scenario: Misleading registry or unavailable coding plan
- **WHEN** public scores or listed context limits conflict with verified deployment evidence, entitlement or harness support
- **THEN** the selection uses the applicable limits, reports the evidence and excludes ineligible routes including fallback without a live inference request.

### Requirement: Qualified and discoverable project skills
Mini SHALL record exact skill provenance, license, digest, dependencies, effects, format and harness review, paired evidence of benefit and authorization before making a skill available for an assignment.

#### Scenario: Approved required skill missing
- **WHEN** an approved pinned artifact is absent from the project
- **THEN** the runtime retrieves exact bytes from its approved upstream or verified cache, stages them inertly, verifies integrity, installs locally and checks discovery in the target harness before starting the role.

#### Scenario: Failed qualification or installation
- **WHEN** review, digest, benefit, policy, target visibility or readback fails, a version conflicts, or an offline artifact is missing
- **THEN** the operator receives the specific outcome, prior working installation is preserved, and unrelated roles continue. Optional omissions require an explicit no-skill route.

#### Scenario: Duplicate materialization
- **WHEN** the same approved artifact is requested concurrently or after restart
- **THEN** one installation records project, role, source, digest, destination, discovery and prior state, and the report identifies any limits on role-level isolation.

### Requirement: Cross-pack compatibility and evidence
Mini SHALL consume Full's versioned contract and frozen decision corpus offline and retain legacy manifest operation and the single-builder alternative.

#### Scenario: Bounded pilot
- **WHEN** the baseline and bounded-specialist configuration are evaluated on the same capability, build and policy
- **THEN** independent verification records closure correctness, duration, quota or tokens, steering, duplicate work and handoff failures, including negative evidence. Reflect can propose future changes without promoting them.
