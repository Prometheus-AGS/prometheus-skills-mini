## Why

Issue #118 identifies a legacy verifier that can accept a cited control even when it rejects nothing. A producer can also rewrite its own assertions after seeing the implementation.

## What Changes

- Freeze the actual feature and step bytes with the calibrated scenario, before production generation.
- Protect their paths in the shared pre-tool decision and verify their identities again at the runner and recorder.
- Compare each new legacy PASS with the adopted control predicate and retain the comparison. Continue reading historical observations. Use the existing native enrolled checker for journal admission.

## Capabilities

### New Capabilities

- `independent-oracles` covers authorship, adopted file identity and control evidence.

## Impact

Affects the contract adoption writer, pre-tool adapters, item and whole-packet evidence recording, and authoring guidance. Uses existing SHA-256 snapshots, gate receipts and signed contract amendments.
