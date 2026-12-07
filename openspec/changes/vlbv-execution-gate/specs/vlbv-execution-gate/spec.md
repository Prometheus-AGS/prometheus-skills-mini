## Purpose

Admit execution of a managed verification packet only when the current candidate has boundary authority, and surface early attempts at supported host boundaries.

## ADDED Requirements

### Requirement: Canonically admitted runner operations

The system SHALL require current run, phase, contract, candidate and item authority on pack run and record operations and prevent a second dispatch using consumed authority.

#### Scenario: A workspace event cannot dispatch a build

- **WHEN** an item refers to a local B4 event without matching canonical authority
- **THEN** the runner refuses before launching the packet or accepting a verdict

#### Scenario: An authorized item runs once

- **WHEN** the same item is submitted twice on a current authorized candidate
- **THEN** the first dispatch retains its reservation and the second requires a fresh scoped repair

### Requirement: Phase-aware host interception

Command and plugin adapters SHALL apply the same pre-tool decision to profiled shell invocations, raw bound commands and frozen edits. They SHALL distinguish enforce, observe and off and allow a hook invocation on unreadable state with an audit gap.

#### Scenario: A Windows-style command during generation

- **WHEN** a managed phase in enforce mode receives a chained PowerShell or cmd invocation for a build
- **THEN** the host receives its native denial with phase and next action and the audit records the attempt

#### Scenario: Observation and state gaps

- **WHEN** the same request arrives in observe mode or without readable phase state
- **THEN** the command is allowed with an observation or a gap recorded without the raw command

#### Scenario: Alternate phase method

- **WHEN** the operator selects a different method for this exact phase
- **THEN** the phase hook allows the invocation and the override does not grant runner authority

### Requirement: Portable control disclosures

The system SHALL distribute the command hook, plugin and static permission adapters with their dependencies and distinguish live prevention from passive detection.

#### Scenario: Host lacks a trusted interceptor

- **WHEN** a project uses a runner-only host and records early files matching the contract output globs
- **THEN** the closure scan reports the paths independently of the scenario verdict
