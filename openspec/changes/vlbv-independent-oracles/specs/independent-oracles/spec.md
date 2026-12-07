## Purpose

Preserve the independent evidence used to decide whether an implemented outcome satisfies its adopted scenario.

## ADDED Requirements

### Requirement: Adopt independent oracle files

An authored VLBV oracle SHALL be frozen before generation or produced by a checker isolated from the implementation diff and admitted under independent authority. The adopted scenario SHALL identify its feature and step files by exact project path and SHA-256.

#### Scenario: Reject stale or late initial files

- **WHEN** declared file bytes differ at adoption, or a maker attempts its first freeze after starting generation
- **THEN** the writer refuses the freeze without advancing the binding

### Requirement: Protect adopted assertions

An enforcing pre-tool adapter SHALL refuse edits to currently adopted feature and step paths. Only an independently authorized material amendment SHALL replace their bound identities. The runner SHALL detect changed files on harnesses without interception.

#### Scenario: Attempt to weaken a frozen assertion

- **WHEN** an edit targets a frozen feature or step and the binding still names it
- **THEN** the adapter denies the write and the recorder refuses PASS if bytes were changed outside that adapter

### Requirement: Evaluate the negative control mechanically

The recorder SHALL require a declared rejection predicate, an identified control and matching captured evidence for a new PASS. Native admission SHALL retain its enrolled checker and machine-readable control predicate. A control mismatch SHALL leave FAIL or BLOCKED available and preserve the first observation.

#### Scenario: Record an unsatisfied oracle

- **WHEN** the candidate cannot satisfy the adopted oracle and a recording session supplies a favorable description of mismatching control output
- **THEN** the recorder refuses PASS, retains the original outputs, and permits an accurate terminal failure without rewriting oracle files

#### Scenario: Consult previous evidence

- **WHEN** a reader opens a result produced before file freezes were available
- **THEN** the historical verdict and its evidence remain inspectable
