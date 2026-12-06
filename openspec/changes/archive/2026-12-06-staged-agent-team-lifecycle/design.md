## Context

The Mini base is bb8dea7d039e3f25fba5bcb10b34758fb7c638d8. Full's capability-planning change landed at b82bc2861d13ebd5dc6337d26774168b54a87c52. Mini #115 is open. Its planning outputs own capability slicing, dependencies and route budgets. Full #298 owns the new portable definitions and decisions. This change consumes both at their boundaries.

## Goals / Non-Goals

Keep the existing project-local CLI usable from a copied skill on Windows, macOS and Linux. Discovery, review and selection can run entirely on fixture files. Deployment, provider invocation, permission expansion, scheduling and KBD closure stay with their existing owners.

## Decisions

| Boundary | Mini integration |
| --- | --- |
| Creator and models | Extend `skills/agent-team-creator/runtime/src/guidance.mts` and `models.mts` through `cli.mts`. Carry findings and exact decisions forward. Use operator-declared offline catalogs and recorded deployment evidence. |
| State and transfer | Use the lock, expected revision, validation and atomic replacement in `state.mts` and task/handoff code. Bind accepted intent and assignment authority to the same durable commit. A global revision alone cannot distinguish an outdated owner from an unrelated sibling. |
| Skills | Inspect reviewed bytes and pinned dependency closure in inert staging. Bind authorization to project, artifact and policy. Stage on the target filesystem, preserve prior state, verify actual harness discovery, reconcile on restart. Protect install destinations and fetches at the untrusted-artifact boundary. |
| Phase consumers | Creator, manage, handoff and models retain local entry points. Assess/Analyze read briefs and findings. Plan binds the roster to accepted slices. Execute/resume consume accepted revisions. Reflect records outcomes with provenance. |
| Generated output | Author runtime in `runtime/src/*.mts`, tests in `runtime/test-src/*.mts`, compile into the skill's `scripts/` and `tests/`. Generate Claude and Codex distributions using the root distribution generator. Update site documentation from the same accepted contract. |

The frozen v1 corpus comes from Full PR #299 commit 40d43b795fa7f20dfba7c18d30d22501cff10d8e in evals/staged-agent-team-lifecycle/v1. Mini imports the Git blobs and verifies every SHA256SUMS entry. Compare observable decisions and reasons, including explicit unsupported outcomes. Keep legacy data in its original format until an authorized revision. A Mini-specific wire format would make the compatibility oracle circular.

## Risks / Trade-offs

- A manifest can claim an unsupported native binding. Require discovery evidence for the actual target and describe its isolation limits.
- A process can exit between fetching and committing. Keep verified bytes separate from dispatch authority and preserve the previous usable installation until readback succeeds.
- Main's six OS/Node jobs failed on the starting commit. Record baseline failures separately and require green release checks.
- Specialist overhead can exceed any benefit. Run a paired bounded comparison and keep staged teams opt-in absent supporting evidence.

## Migration Plan

Use the compatible local OpenSpec pin and retain active and archived changes. Recheck the release head before bumping. At this base the next minor is 1.24.0. Update versioned package, lockfile, skill-system manifest, changelog, generated distributions and site. Use a reviewed PR. A main merge changing the package version triggers the native release workflow. Verify tag target, 24 tool payloads, SHA256SUMS, service-images.json and docs deployment before reporting publication.
