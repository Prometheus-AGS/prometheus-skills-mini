# Prometheus Skills Mini

Mini supplies portable skills, project workflows and agent-team tools for
AI-assisted development. Use it to plan a change, assign ownership, implement a
specification and retain progress without installing the full pack's native
toolchain.

[Documentation site](https://prometheus-ags.github.io/prometheus-skills-mini/) ·
[Skill catalog](https://prometheus-ags.github.io/prometheus-skills-mini/docs/catalog) · [Maintenance](docs/maintenance.md) ·
[Contribution rules](AGENTS.md)

## Start with a user outcome

For a complete example, follow [a small change from request to handoff](site/docs/getting-started/worked-change.md). For a project with instructions already in Git, start with [audit and preview](site/docs/context/prometheus-context-bootstrap.md). For another installation on the same machine, follow the [service ownership guide](docs/native-releases.md#service-installation).

## Choose a spec engine

`kbd-apply` speaks three spec engines through one registry (`lib/kbd/spec-backend.mjs`):
**OpenSpec 2.3.0 (primary, exact pin; needs Node.js 22.20.0+)**, **GitHub Spec Kit** (the backup, `speckit`, pinned to [spec-kit v1.3.0](https://github.com/github/spec-kit) — artifacts under `.specify/` and `specs/<slug>/`), and **native-kbd** (compatibility for existing native projects). `/kbd-init` initializes OpenSpec on new projects, or Spec Kit with `--spec-engine speckit`. Detection prefers an explicit `.kbd-orchestrator/project.json` `specBackend` pin, then OpenSpec, then Spec Kit, then native-kbd. All five adapter ops (list, progress, mark-done, verify, archive) are implemented for every engine as pure-Node `.mjs` (Windows-safe, no shell). Engine metadata and version pins live in `config/spec-engines.json`; when a new Spec Kit release ships, bump `pinnedVersion` there after confirming the adapter still matches the `specs/` layout — see `skills/kbd-apply/SKILL.md` for the update procedure and for how to register additional engines.

## Choose mini or full

| | Mini | [Full skill pack](https://github.com/Prometheus-AGS/prometheus-skill-system) |
|---|---|---|
| Intended use | Portable process, team, research and UI guidance | Broad language/domain guidance, learning and optional native tools |
| Source layout | Flat `skills/<name>/` | Categorized skills, flattened for distribution |
| Core prerequisites | Node 22.20+; Git for a source checkout | Node, Git and Bash; individual workflows can require Python, jq or Rust |
| Platforms | Node entry points for Windows, macOS and Linux | Windows skills through Git Bash or WSL; native services on macOS/Linux |
| Optional infrastructure | HTTP memory/model services; a supplied Docker Compose stack | Native memory, knowledge, gateway, research and execution components |

Mini's portable entry points do not require Python, Git Bash or WSL. Individual
skills can still describe external toolchains or carry optional helpers with
their own prerequisites. Read the selected skill before using it. Source support
for a platform is separate from acceptance in a particular installed harness.
See [platform and release limits](docs/maintenance.md).

Do not install mini into a native home already containing the full pack. They
share skill names and can shadow each other. On such a machine, use mini only in
The Boss application's own managed data directory. The install-scope check
reports conflicting copies and offers no automatic deletion.

Counts, target IDs and existing release declarations come from
[skill-system.json](skill-system.json), [package.json](package.json) and the
owner-controlled [versions.toml](versions.toml). This README does not select a
new release or certify the candidate working tree.

## Get the skills

Keep a durable checkout for local plugin registrations and generated command
files; both can refer back to that checkout.

```bash
git clone https://github.com/Prometheus-AGS/prometheus-skills-mini.git
cd prometheus-skills-mini
npm ci
node scripts/doctor.mjs --human
```

For native KBD and knowledge commands, install the release-matched `prometheus` and `pk` executables:

```text
npm run install:native
```

To choose native, Docker, or an existing instance separately for each optional service, use [service installation](docs/native-releases.md#service-installation).

Add the printed bin directory to the harness's PATH. Mini verifies the SHA-256 of its platform-specific release assets before installation. An absent asset falls back to the pinned Cargo source. Use `--bin-dir` for an application-owned directory. See [native release installation](docs/native-releases.md) for exact targets, optional service downloads and fallback requirements.

The doctor reports runtime, tool, service, skill-copy, KBD and installation-scope
findings. Optional-service warnings do not prevent local file workflows. Its
plugin-source check inspects Claude Code registrations only; it does not inspect
Codex registrations or certify live hook execution.

On a machine without the full pack, the following explicit fix copies mini's
skills into the selected home's `.agents/skills` and `.claude/skills`:

```bash
node scripts/doctor.mjs --fix copy-skills
```

The fix creates ownership receipts for new copies. It updates only receipt-owned
files that have not been edited, preserves user-owned content, never deletes
extra files and refuses a detected full-pack installation. Read the fix result:
preserved files can still differ from the checkout. `MINI_DOCTOR_HOME` selects an
alternate home for this doctor and fix; normal execution uses your user home.

Claude and Codex plugin packages are a separate installation surface under
`dist/plugins/`. Register the accepted package through the owning harness's
supported marketplace flow, including its hook trust controls. Follow
[plugin distribution](site/docs/distribution/plugin-marketplace.md) for payload
layout, source-path recovery and registration limits.

For contributors preparing a complete source change, these commands materialize
the packages and compare them with their source:

```bash
node scripts/generate-skill-system-distribution.mjs
node scripts/generate-skill-system-distribution.mjs --check
```

Generation belongs after the whole production phase. A successful byte/mode
comparison establishes distribution consistency, not installed-harness
acceptance. POSIX mode checks report when their filesystem capability is
unavailable; see [distribution permissions](docs/distribution.md).

## Start a useful workflow

Open a project in your harness and ask for the installed skill by name:

> Use `kbd-process-orchestrator` to plan a small feature here. Record the
> specification, production entry point, acceptance criteria and file ownership.
> Implement the complete production change before its local integration gate.

KBD keeps change/task identity across sessions and uses OpenSpec as its spec
backend. The managed OpenSpec runner stays on the pinned OpenSpec 2.3.0 (a newer
release is only reported), verifies read-only at session start and refreshes
generated integrations at phase entry, with explicit pending and migration
outcomes; see
[its lifecycle contract](lib/platform/openspec/README.md). Missing providers or
prerequisites must remain visible rather than becoming a completion claim.

Use `iterative-evolver` for an improvement cycle, `deep-research` for a sourced
investigation, and `prometheus-ui-ux` for UI or product copy. UI routing preserves
project design authority and chooses focused craft guidance. Start with
[UI routing and project adoption](docs/ui-ux-routing.md).

Phases close only against an adopted completion contract: adoption and amendments go
through the canonical decision writer, Plan→Execute readiness is deterministic
(READY/BLOCKED/REJECT-STALE/REJECT-IDENTITY), and the terminal evaluator consumes
scenario-result evidence — FAIL never closes, missing or stale evidence is BLOCKED,
and reflection alone never creates a successor phase. See
[Phase completion contract](docs/phase-completion-contract.md).

At the end of a goal turn, `kbd-goal-check` records whether the session should
end or take one more authorized action. Only `CONTINUE` requests another turn.
After a B4 mismatch, the owner receives the original evidence and a choice
between authorizing a scoped repair and closing the goal unmet.
[Record a goal decision](docs/value-scenario-workflow.md#end-a-goal-session)

During generation, the execution gate can refuse a build, test or adopted
scenario and identify the active phase. The boundary runner admits the adopted
commands against the authorized source and records what they actually did.
Freeze feature and step files when adopting the scenario. A passing scenario
needs a negative control that produced the predeclared rejection.
[Value scenario workflow](docs/value-scenario-workflow.md)

To inspect a harness and model pair from an installed package, run
`node "<package-root>/scripts/kbd-profile.mjs" codex --model gpt-6.2-astra --json`.
The profile distinguishes configured capabilities from observed acceptance
results. [Issue 118 acceptance evidence](evals/reports/issue-118/README.md)

## Teams, models and memory

`agent-team-creator` creates or imports teams and stages native definitions.
`agent-team-manage` tracks tasks and ownership; `agent-team-handoff` records
destination acceptance before transferring a claim. Export produces a proposal;
normal project adoption finishes with `install-project`. Neither operation
launches agents or proves that a native harness discovered them.

Preserve an explicit selected team. Adopt a sole installed team; ask for a
selection when several are ambiguous. Use actual harness delegation and disclose
sequential fallback when unavailable. Model policy resolves from team to role to
skill to task. Choose concrete available model IDs and supported reasoning
efforts; catalog prices and capabilities are evidence inputs, not live inference
results. Independent review follows completed production.

Team state and lessons have a file tier. Optional publication uses a durable
outbox and the memory server's `POST /api/v1/memory` contract, with a learning
envelope and explicit project identity. Missing project identity blocks
publication with a durable diagnosis rather than routing a private lesson to a
global identity. These identity fields are retrieval filters; they do not
establish server authorization or private storage. Mini does not depend on the
full pack's Python or Cortex learning pipeline. Read [the team guide](docs/agent-teams.md) and
[models and memory](skills/agent-team-creator/references/models-memory.md).

## Optional services and Companion

The supplied Compose stack has three containers: SurrealDB, surreal-memory and
liter-llm. It uses loopback interfaces and persistent volumes; it does not install
Docker or require a host Rust toolchain. A managed application supplies private
credentials and selected image identities. Read [service operations](docs/service-operations.md)
and [the Compose README](docker/README.md) before starting or updating it.

```bash
node scripts/services.mjs status
```

Mini can discover existing full services without taking ownership of them. Full
native memory uses `memory/mcp`; mini Compose defaults to
`memory/main_local_384`. Changing service owners is an explicit dataset and
backup decision. The packs do not promise automatic data migration.

Prometheus Companion is a separate optional extension for connected control-plane
and peer-sync features. Mini remains usable without it. See the [Companion README](https://github.com/Prometheus-AGS/prometheus-companion/blob/main/README.md) for its installation and control plane, and the [Full README](https://github.com/Prometheus-AGS/prometheus-skill-system/blob/main/README.md) for the broader pack. Mini’s [service guide](docs/service-operations.md) covers the processes it owns.

## Update, recover and uninstall

Record the accepted source/payload identity, installation scope and ownership
receipts before updating. Preserve user edits, project state and service-volume
backups. Update a clean durable checkout to an approved release, then replace
owned payloads through the original harness or application installer. For native
skill copies, the doctor's `copy-skills` fix updates eligible receipt-owned
files; it does not remove skills that disappeared from the new release.

Mini has no full-pack immutable-generation rollback API or blanket uninstall
command. Restore an approved previous payload through its owner. To uninstall,
remove its harness registration and only the copies identified by installation
receipts after preserving edits. Leave unrelated skills, project state and
service data alone. Stopping or taking down the Compose stack retains its named
volumes. A payload rollback does not reverse a database migration. Follow
[maintenance and recovery](docs/maintenance.md).

## Contribute and maintain

Read the [repository contribution rules](AGENTS.md) and [Claude instructions](CLAUDE.md). Preserve provider schemas, upstream licenses,
attribution, protected scenarios and owner-controlled pins.

Complete the whole coherent production phase before authoring, modifying or
running tests, generation, builds or independent review. Then use local full
integration gates through real production entry points and collaborators. Hosted
CI, isolated unit results and historical platform receipts do not establish
acceptance of later work. Record exact source identities, commands, outcomes and
remaining limits before proposing a release or push.

Authored team runtime lives in `runtime/src/*.mts`; installed compiled `.mjs`
and generated payloads are reconciled at the final boundary. Published version
and compatibility decisions require owner approval. The original port analysis
and old measurements remain historical records, not current installation
promises.

Licensed under [MIT](LICENSE). Imported and adapted guidance retains its own
license and provenance records.
