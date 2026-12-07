# Design

## Context

The harness data has one supported Codex skill-root field backed by a historical full-pack capture. Retain its provenance and distinguish that carried observation from a run in mini. Existing hook declarations describe session start and subagents. The doctor and KBD handoff already consume the same JSON reader. The model selector has layered cost, tier, capability and explicit-ID constraints. A staged route also checks operator authorization and actual deployment limits.

## Goals / Non-Goals

Keep the runner and terminal checker independent of the model. Use evidence scoped to the actual harness, model and platform. Implement no provider-specific skill forks or remote probes in a hook.

## Decisions

1. Extend each harness profile with field-level values and source URLs. Documentation identifies candidates for early control. A supported claim requires local evidence. A capability can be unknown even when the vendor documents a plausible related product.
2. Keep model identity, measured dimensions and resident rendering policy separate. A family alias establishes identity only. Measurements require a named sample and deployment. Use conservative prose when the profile or active hook is uncertain.
3. Declare certification cells for native pairs and same-model gateway comparisons. Each platform needs the three issue scenarios and per-case metrics. Preserve narrower historical observations.
4. Apply maker/checker separation after existing eligibility filters. Rank eligible independent candidates by observed purpose-specific success, then preserve existing ordering. Report unknown measurements and unavailable independent checkers.
5. Keep runtime assets inside the distribution. Offline doctor and hook paths read local files. The team runtime remains standalone with offline catalog support.

## Risks / Trade-offs

Static tool rules cannot see KBD state. A hook requiring trust, failing open or missing subagent calls cannot stand in for runner enforcement. Unknown measurements warrant an explicit fallback. Successful execution of the pack runner alone gives no basis for a native-cell claim.

## Verification

Drive normal entry points in the final acceptance packet. Inspect the harness/model identity, retained controls and observed per-case outcomes under the issue's three-platform contract. Record unavailable platforms or harnesses as unverified. The first-run failure and B5 decisions belong to the goal-terminal-states change.
