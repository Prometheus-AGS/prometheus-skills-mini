# kbd-scenario-admission Specification

## Purpose
Give a Mini user a stable, independently verifiable native decision after a scoped repair, handoff or restart.

## Requirements

### Requirement: Canonical scoped admission

Mini SHALL use the pinned native writer for opted-in admission, readiness and close. Signed first-run evidence, adopted membership, accepted component identities, machine-readable reasons and next actions SHALL survive handoff.

#### Scenario: Repair one missing control
- **WHEN** A has passed, B has retained positive evidence and B lacks its adopted control
- **THEN** readiness identifies B alone, prose cannot clear it, premature close emits zero terminal events, one control comparison repairs B, A retains its exact receipt and zero repeat dispatches, and close plus replay emits one terminal event across the two adopted scenarios.

#### Scenario: Incompatible or competing inputs
- **WHEN** the writer lacks the adopted mode, evidence is stale or belongs to another candidate, an input is invalidated, or two writers race
- **THEN** the installed adapter exposes the canonical refusal or conflict, accepted siblings retain valid evidence, and fresh readers see a consistent journal.

### Requirement: Installed discovery and handoff

Mini SHALL expose the adopted scenario and signed disposition through its installed entry points, including when the operator changes harnesses within a nested phase.

#### Scenario: Author and exercise a selected journey
- **WHEN** discovery selects a finite frontier and the user approves a CLI scenario
- **THEN** discovery and authoring perform zero executions, and the authorized phase-end runner records an observable outcome, a sensitive control, and their requirement-to-disposition links.

### Requirement: Consume signed focused prerequisite recovery

Mini SHALL offer the unused native recovery grant for a failed focused prerequisite only when its predecessor, scenario and current owner match. The native writer SHALL remain the authority for admitting the operator-signed correction.

#### Scenario: Resume the same prepared item
- **WHEN** the original prerequisite fails before physical work and the native writer admits its corrected packet
- **THEN** the installed Mini worklist identifies that grant, the item runner executes the corrected steps in order, and replay preserves the original receipt and starts no further physical work.

### Requirement: Requalify one exact Git candidate after a settled focused pass

The KBD host SHALL admit one explicitly signed candidate-specific successor to a fully passed focused grant. It SHALL verify the original owner, binding, three terminal receipts, new Git commit and tree, fresh prepared root and candidate-specific inputs. It SHALL enforce the adopted oracle and command order and preserve the original evidence and frozen parent scope.

#### Scenario: Candidate-specific preparation precedes the same focused case and control

- **GIVEN** the current owner has three distinct, successfully settled gates in the same focused grant
- **AND** the operator signs the permitted successor for a different exact source candidate and a fresh verified prepared root
- **WHEN** the operator admits the successor and dispatches its unchanged commands through the focused runner
- **THEN** exactly one successor is admitted, its prerequisite completes before the case, and the dependent control follows the case
- **AND** the three resulting receipts and actual starts belong to the successor while the parent, freeze and historical receipts retain their identities

#### Scenario: Reject stale, duplicate, altered or broadened candidate authority

- **GIVEN** the fully settled predecessor and an existing frozen scope
- **WHEN** the submitted authority repeats a consumed edge, changes the predecessor, receipt, candidate contents, commands, command order, fixture or ownership beyond the permitted candidate-specific substitutions
- **THEN** the host refuses the invalid operation without adding an unauthorized edge or starting the disallowed process
- **AND** submitting a later command before its prerequisite has settled is refused
