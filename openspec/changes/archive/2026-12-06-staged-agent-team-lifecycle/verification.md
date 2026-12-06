# Qualification receipts

## Baseline

Mini origin/main was `bb8dea7d039e3f25fba5bcb10b34758fb7c638d8` when the isolated branch `codex/mini-staged-agent-team-lifecycle` was created. The preceding release was v1.23.1 at `4d1138253e6b1d24afa2513f3076e4a41bd1d481`. The candidate minor is 1.24.0. The draft PR is [Mini #117](https://github.com/Prometheus-AGS/prometheus-skills-mini/pull/117).

The copied CLI accepted a simple goal without a story and resumed an existing v1 manifest with a static local model catalog. The fixture isolated its home and executable lookup and verified that the saved manifest bytes survived both reads. The six platform/Node combinations and the existing real-CLI integration passed after the approved CI fixture repairs at `b0e0682ea26f9253dd0ba4e0ed5de59de899beaf`. [CI run](https://github.com/Prometheus-AGS/prometheus-skills-mini/actions/runs/47670153130)

## Interim independent qualification

A separate verifier extracted Mini `f7c001a4ed1f8800c9a29b0be9869f8a83a2f969` with Git and exercised the committed Codex distribution in a disposable directory using Node 24.21.0 and Codex 0.169.0. Full PR #299 had published runtime `835c1b791696c73bc685c2b64685db33ee3a7ca2` and frozen corpus tree `6455d3d128ee3e9b7d466a3cb5221f8d31bf1d28`.

| Command | Independent observation |
| --- | --- |
| `node scripts/tests/staged-agent-team-lifecycle.integration.mjs` | A live writer blocked transfer. After exit, an uncertain effect still blocked it. A matching destination readback allowed transfer. Replay was idempotent, a stale completion failed and the sibling's ledger and assignment survived. One loopback fetch installed the approved fixture into the project. A fresh Codex inventory matched its name, enabled state, scope and path before role admission. |
| `node evals/staged-agent-team-lifecycle/compare-rosters.mjs` | The builder plus verifier returned two correct outputs in 1,253 ms using 2/3 worker slots and seven CLI calls. Adding a disjoint specialist returned the same two in 1,728 ms using 3/3 slots and eight calls. Neither arm lost or duplicated an output. |

The paired comparison used local processes, zero inference tokens and zero provider spend. Its fixed fixture required zero operator interventions. Timing is a single observation. The comparison supports keeping the simpler baseline and making staged rosters opt-in.

The interim transfer proof began at generation one and used a running ledger entry for the sibling. The skill test supplied an existing paired-benefit receipt and ended at admission. Mini `524f0bfa` extended the sibling proof with a permission-limited live process that continued writing its own fixture across the transfer and the later required-skill change. The implementation owner ran that updated test successfully; the independent run above identifies the earlier candidate.

## Release qualification

The final Full implementation is PR #299 at `40e6636f060f83500ed46c309eda81ba02b8bb02`. Its frozen v1 tree stayed identical. Mini's independently approved runtime candidate is `ff36d5d6589e4fd6eef4b60098c786a03fdbc272`. Source, generated Claude and generated Codex CLI modules shared Git tree `7d618873450b074b006439c72cfc844efdf2d714`. The immutable release-fixture correction at `819724b2585ddfdb45825ef6f358a42a15c38cbc` preserves that runtime tree. It initializes the disposable canonical project before checking its physical ledger.

| Area | Result |
| --- | --- |
| Three checkpoints | All 41 observed decisions and reason codes matched Full's independent report. The read-only draft, optional story and skipped Analyze, advisory assessment, accepted diff and versioned resume used the project CLI. Both generated distributions passed the same suite. |
| Transfer | The CLI reconstructed roster revision 7, generations 3/2, attempts 1/2, quotas 9/12 and both evidence sets. Both orders of ambiguous worker evidence blocked transfer. Destination readback, replay and old-owner fencing passed while the same sibling PID continued working. |
| Routing | Explicit selection of a second authorized route persisted into the handoff. An independent probe exhausted a zero-price route's available quota and observed the operator reassessment signal. The configured catalog, policy, budget and deployment checks used synthetic inputs. |
| Skills and harnesses | The approved fixture was downloaded over loopback, checked, staged, installed and discovered through Codex's native app-server before admission. Interrupted installs recovered on both sides of state commit. A fixture reader for each of seven other harnesses qualified exact project, harness, name, path, scope, enabled state and freshness. Those checks exercise the adapter contract on macOS. Native vendor discovery for those other harnesses requires an operator-supplied adapter. |
| Paired evidence | On the frozen vocabulary case the unassisted fixture returned 0/1 correct and the assisted case returned 1/1 with zero regressions. The receipt pilot accepted 2/2 outputs in both arms. Baseline consumed 2/6 worker calls in 671 ms, specialists 4/6 in 1,044 ms. Both recorded zero steering, duplicates and failed handoffs. The package-checksum pilot likewise observed 2/2 correct, zero premature closures, and 2/3 versus 3/3 workers. These deterministic trials used no paid inference. Keep the single-builder default. |
| Legacy and distribution | The isolated team suites passed 34/34 with Mini's released v1.23.1 arm64 macOS executable verified against its published SHA-256 `d1f531b31afb7c0b1b2c8fc77ae6b662321cd1a50c62d79387a32f7c302a8f1c`. The three canonical-link tests used a disposable ledger, synthetic signer and disabled control plane. All 106 skills matched the regenerated plugin packages. The deployable Docusaurus build passed. |
| OpenSpec | npm's stable distribution tag and the local CLI were both 2.3.0. The project-local Claude and shared skills matched the official version's templates including all router references. Native update dry-run returned zero changes/failures. Strict change validation and full validation passed before archive (58 items). |

The independent verifier approved after reproducing and retesting four findings on explicit route binding, quota reassessment, ambiguous worker observations and the frozen sibling generation. The independent Mini report SHA-256 is `9a5340c84df5b2ad7a0c48476b4c902e24a64e28729e8d4bc1b7fcdf5ee34f28`. The canonical Full report SHA-256 is `8772f775ff22c8c52c5d0be6736b09eb5f00d9e90d9341597d54bdbe1294d4fb`. The independent assessment used Node 24.21.0 and Codex 0.169.0.

Reproduce from an identified checkout with project-local dependencies. The native Codex proof requires an installed Codex executable and Git. It supplies disposable home, policy and project directories and sends only discovery RPCs.

```text
node scripts/tests/staged-agent-team-lifecycle.integration.mjs
node --test scripts/tests/staged-team-harness-discovery.test.mjs scripts/tests/staged-agent-team-compatibility.test.mjs scripts/tests/openspec-project-integrations.test.mjs
node evals/staged-agent-team-lifecycle/compare-rosters.mjs
npm run check:distribution
npm run build:deploy --prefix site
```

The PR records the final CI, merge, release and documentation publication links as they become available.

Release checks were submitted on the candidate branch. The implemented corpus passed all seven CI jobs at `bf5bc49a`. On the reviewed runtime `ff36d5d6`, Windows and Ubuntu Node 22/24 and the real-CLI job passed while both hosted macOS jobs awaited runners. Focused checks passed locally on macOS Node 22.20.0 and 24.21.0. Merge requires green hosted checks on the final archive commit.

Native archive appended six requirements to the existing eight and retained the 36 other active changes. The pre-existing generated purpose placeholder in the affected main spec prevented strict validation. Replacing that placeholder with the scope of its existing requirements cleared the warning. The resulting main spec passed strict validation, and the full repository passed 57/57 after archive.
