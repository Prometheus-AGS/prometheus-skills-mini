# Value-led scenario workflow (mini #69)

Compact Node-only counterpart of the full pack's value-scenario workflow
([full #196](https://github.com/Prometheus-AGS/prometheus-skill-system/issues/196)),
under the policy of #68. Three small instruction-only procedures turn a broad
intent into a finite set of useful scenarios and an honest, scoped verdict. They
reuse the adopted contract (#60) and phase closure (#59/#66) and add no runner,
ledger, schema field, daemon or phase system. Method background: the
independently published VLBV paper cited in `value-scenario-discovery`.

| Invoke | Does | Never does |
|---|---|---|
| `/value-scenario-discovery <phase-or-contract>` | Proposes a finite, owner-calibrated frontier | Adopts scope, authors tests, runs anything |
| `/bdd-cucumber-js author-only <contract> <IDs>` | Writes features, real assertions, steps, config and an assertion map for adopted IDs | Executes, imports support code, installs, dry-runs, edits protected scenarios |
| `/value-scenario-verify <contract>` | Runs the adopted boundary packet once at the authorized completed boundary and returns scoped evidence | Replaces a runner, starts early checks, retries blindly, publishes, creates a successor |

## Order of use

1. **Define** in Assess/Spec/Plan with `value-scenario-discovery`. Only
   owner-adopted cases enter `adopted-contract.json` `scenarioMatrix`.
2. **Author** from the owner-calibrated scenario IDs before generation. Freeze
   feature and step paths and their SHA-256 values in each scenario's
   `oracleFiles`. For a late replacement, give a separate checker the adopted
   contract and examples in a workspace without the candidate or its diff.
   Stage replacement paths, then adopt them through a signed amendment.
3. **Implement** every planned production change. The frozen assertion files
   and their expected rejection are available throughout generation.
4. **Verify** once the complete value phase is implemented and separate authority
   names the actual boundary, candidate and effects. A task, hour, commit,
   checkpoint, reviewer request or compiler problem is not that boundary.

## Calibration

Review a few examples: an ordinary useful operation, an available but irrelevant
test (deferred with its reason) and a rare mandatory constraint. Likelihood stays
qualitative or `UNKNOWN`; no probabilities are invented. A material model or
context change sends unfamiliar candidates back through review.

## Dispositions

| Situation | Disposition |
|---|---|
| Exercised production oracle unmet | `FAIL` |
| Required assertion never observed, disabled or always true | `NOT_EXERCISED` |
| Stale candidate/config/oracle, missing runner/permission/fixture, failed cleanup, uncertain effect | `BLOCKED` |
| Correct scoped observation, effective negative control, limits and cleanup met | `PASS` within that scope |

A zero exit never passes. Product failures stay separate from prerequisite,
fixture, permission and evidence failures. Earlier failures, consumed budget and
unknown effects are kept. An independently authorized B5 repair is a complete
implementation batch followed by one targeted rerun, with lineage retained. In `boundary-results.json` the
evaluator treats only `PASS` and `FAIL` entries as decided; `BLOCKED` and
`NOT_EXERCISED` leave the phase open.

## End a goal session

From the consumer project, record each scenario through the installed
`kbd-item-run.mjs`. Use `record --receipt` for an enrolled native checker.
For a legacy whole packet, supply the observed verdict and paths to the original
output and source files. If an exercised scenario returned a pending order where
the adopted oracle required a fulfilled order, the two commands would be:

```text
node "<package-root>/scripts/kbd-item-run.mjs" record-packet --phase orders --item CS-1 --verdict FAIL --attempted "node order.steps.mjs fulfilled.json" --observed "expected fulfilled, observed pending" --evidence "b4-receipt.json" --source "order.mjs"
node "<package-root>/scripts/kbd-goal-check.mjs" --phase orders --record
```

Use the IDs, observations and files from the actual run. The CLI writes the
structured evidence. At the default failure threshold, this example prints
`STOP FAIL` and names the owner who can authorize a scoped B5 repair or close
the goal unmet. A second reader can omit `--record` to read current readiness.
The phase directory retains `goal-session.json` and terminal receipts under
`evidence/goal-decisions/`. Phase closure still requires the phase evaluator.
[Verdict flags](../skills/value-scenario-verify/SKILL.md#return-evidence-to-the-existing-writer) · [Goal decisions and owner signatures](../skills/kbd-goal-check/SKILL.md) · [Legacy B5 procedure](../skills/kbd-process-orchestrator/references/legacy-b5.md)

## Closure

For a contract adopting `scenarioAdmission`, use the enrolled harness to
capture the positive observation and required control. Submit the checker gate
receipt through the Mini item adapter and read back native readiness. Full's
[disposable UAR example](https://github.com/Prometheus-AGS/prometheus-skill-system/blob/v1.21.0/openspec/changes/archive/2026-11-30-admit-kbd-scenario-evidence/verification.md)
shows why the control matters. Changing the expected run left the client-turn
check unresolved. A signed repair retained the original positive chat receipt,
kept the run and saved chat fixed, and started one comparison with a different
expected turn. The historical PASS was comparison data. For the procedure, see
[the Mini boundary reference](../skills/kbd-process-orchestrator/references/boundaries.md#working-one-open-item-at-a-time).

For a legacy contract, evidence goes to the existing `boundary-results.json` consumed by
`scripts/kbd-phase-close-eval.mjs`. Reports keep authored implementation,
measured acceptance, demonstrated runtime value, unresolved gaps and release
authority separate. Unsupported closure vocabulary stays refused.

## Limits

- Pack-owned run and record commands check boundary authority on every harness. Trusted
  command hooks can deny early shell calls. OpenCode uses its plugin API, and Zed accepts
  static terminal permissions. The closure packet reports matching early runner artifacts.
- API and CLI scenarios need no browser, Rust toolchain, shell/Python helper or
  service. Browser/video adapters and the full testing catalog are not shipped.
- Node compatibility is not Windows qualification; untested environments are
  reported, not assumed.
- For the 1.25.0 goal decision, both issue 118 acceptance scenarios reached
  `STOP FAIL` in one turn on the macOS and Linux CLI and in prompted Codex on
  macOS. Windows remains unverified. [Acceptance receipts and coverage](../evals/reports/goal-terminal-states/README.md)

See also: `docs/phase-completion-contract.md`.
