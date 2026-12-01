# Mini #69 local qualification

On 2026-11-30, a maintainer could recover the exact spec identity for a registered change using Mini’s installed Node CLI on macOS x64. A sibling outside the registered change did not enter the digest. Comparing the same successful process output against a different expected spec identity triggered a real assertion failure.

## Candidate and fixture

Mini 1.22.0 ran from a fresh Claude plugin cache with Node 24.18.0 and the released Full 1.21.0 Darwin AMD64 executable, SHA-256 `024c5ade8bb74696b0ada90f24cd4b7493ab66173337a0e16ca7c58e120f4566`. Full’s reference checkout was `b15f1aa57e7cb9b2006bf8c75c6dab6bcab3d994`. The disposable project used an independent device signer, data directory and real canonical journal. No browser, provider call or service was needed.

The installed `value-scenario-discovery`, `bdd-cucumber-js` and `value-scenario-verify` instructions matched the source and both generated copies byte for byte. The selected host was the local Codex session applying those installed instructions. The exercise did not send a prompt to a model through Claude Code.

## Discovery and authoring

The finite frontier selected an ordinary resume journey, retained the integrity constraint that changing the requirement must invalidate the expected digest, and deferred browser rendering because it cannot affect this CLI decision. Likelihood was unknown. Only the registered change entered the disposable phase. Before B4, the session wrote the frontier, Gherkin feature and executable Node observation script. Discovery and authoring started zero scenario processes. A real assertion used a precomputed expected value derived from authored fixture bytes. This exercise used Node’s built-in assertions and recorded its own stdout. Cucumber support-code loading and browser adapters were unexercised.

## B4 commands and observations

The fixture contained one registered change, `recover-identity`, with spec `phase/spec.md` containing the UTF-8 string `Operators can recover the accepted requirement identity.` and one trailing LF. An unrelated change contained a separate spec. Fixture SHA-256 was `0503873550bc6fefe92c0c05c2eb2a5cd13bb534a135e39ff38794bbfcc5732b`. Commands below show project-relative arguments, with paths standing for the frozen fixture and the actual package.

```text
prometheus kbd --path <project> phase create --id verify-digest --title "Verify the adopted delta identity" --command-id issue-69-phase
prometheus kbd --path <project> change register --phase verify-digest --id recover-identity --title "Recover identity" --command-id issue-69-change
node <installed-mini>/scripts/kbd-spec-delta-digest.mjs --root <project> --phase verify-digest
```

The oracle hashed the literal string `recover-identity/phase/spec.md`, one tab, the fixture SHA-256 and one LF. The installed CLI returned the independently expected `77f78a58a143ce0635d58d0812eeadea0a69aa221806a78e1ef15ed34e08aea4`. Substituting the word “replace” for “recover” in the expected fixture gave `c85ce5655ee05b550280fa290cfc0ac33c942387e8c4689535d3fc7ba8550d64`. Comparing that value with the saved CLI output raised `ERR_ASSERTION`. The control caused zero additional CLI dispatches.

| Read path | Observation |
| --- | --- |
| Installed Mini, Mini source, generated Claude and generated Codex | Four independent processes returned the exact expected digest and exit 0. |
| Full `shared/scripts/kbd-spec-delta-digest.sh` on the same project | Returned the same expected digest and exit 0. |
| Installed Mini with `--phase unregistered` | Exit 3, empty stdout. No qualifying observation existed for the unregistered phase. |
| Fresh installed Mini process on the original phase | Returned the same digest. Canonical revision stayed 3, and the original fixture bytes remained intact. |

The observer SHA-256 was `42ccd85daaa07457791b191b5e276db000782d71ef10c63d9dc26d1cc6a6980b`. The assertion map SHA-256 was `c9433288c36bf51316add3d92c8a0ebf20bddc5ae080c8b72d460b4d7fb4de2c`. The JSON command transcript SHA-256 was `d2ae5013c5c45191f83db4c9b0a30b50a16def9c31f5592b62cdf1acf7345b18`.

## Evidence limits

The installed guidance classifies missing prerequisites, stale identity, failed cleanup and uncertain effects as BLOCKED and an unexercised assertion as NOT_EXERCISED. The specified negative control, an unregistered phase and a fresh-process read were observed. Failed restoration, an uncertain external effect and transfer to a nested child phase were not induced by this packet. The #109 native admission packet separately owns fresh-process receipt continuity, scoped repair, decision and terminal-event evidence. The repeated read here establishes only read-only restart continuity. This exercise supplied no acceptance for Windows, telemetry or #62’s broader parity matrix.

## Remaining B4 cases on a separate nested project

The second disposable project used child phase `nested::recovery` and its signed contract `372d88e00d279cd66f5781a41f9331ef8e79d615c70d90dfbcd4c016092cf239`. Mini’s installed adoption adapter bound two scenarios to a registered owner task. Cucumber 13.0.0, already present on this machine, used a project-local ESM configuration and two Gherkin scenarios bound to four real JS steps. The runner exited 0 when the assertions correctly detected both faults.

- **REC-001.** A Node filesystem restore hit ENOENT. The destination still contained the modified value. Receipt SHA-256 was `a79c48a3379b4bd223ea7b1cc835d1da285501c2e36431c4cee615732577450a`.
- **REC-002.** A real loopback TCP peer received the request and closed the connection. The client received zero acknowledgment bytes and recorded the effect as unresolved. Receipt SHA-256 was `8b9f092424ef907762535639f72c1211ed4c2b908c94febb43c929fa9ec5d672`.

The installed close evaluator exited 2. The signed disposition recorded both as BLOCKED at revision 14, with two tool calls, one minute and zero repair attempts. A new CLI process returned the same disposition and the same receipt digests. The refusal digest was `2f77d95ce3fd2b675dab022763a8125e7ef2a52faaa4a16d5eb918fd938ec5cd`. No terminal closure or successor was recorded.

**Nested handoff failed.** The installed `node <mini>/scripts/kbd-handoff.mjs --to codex` exited 1. The canonical active path was `["nested","nested::recovery"]` and the actual nested projection was `phases/nested/children/recovery`. The adapter concatenated the canonical IDs into a filesystem path and refused the existing child. Before this attempt, the installed `kbd-method-context.mjs --phase nested::recovery --write --json` found the correct projection but looked there for the working contract. The binding names `phases/nested::recovery/adopted-contract.json`. Its derived context reported the contract missing despite the live binding and intact snapshot. These two discrepancies block #69’s nested transfer criterion. The original receipt bytes, refusal, consumption and calibration SHA-256 `69d9c3ba831d2bc4e14f5687551e59343525b1f377a87fb79d81c7298b69c7c4` remain available for an affected-only B5 recovery check.

## B5 nested handoff and receiver readback

The corrected Mini 1.22.0 was installed from the regenerated local marketplace into a fresh Claude Code home on macOS x64, using Node 24.18.0 and the same released Full 1.21.0 CLI and disposable signed journal as B4. All 874 installed files matched the generated Claude distribution. The SHA-256 of the sorted UTF-8 inventory (relative path, tab, lowercase file SHA-256 and LF per entry) was `b447eac8a2b2f3d8715f9949dbb6b1f7a9d2872e9f7cc8f39a4aca02eaf41c98`.

| Installed entry point | Observed result |
| --- | --- |
| `kbd-method-context.mjs --phase nested::recovery --write --json --require-resolved` | Exit 0, `RESOLVED_REFERENCES`, empty blockers. The contract digest matched the native binding. Scope retained the two unresolved restore attempts and excluded publication. |
| `kbd-handoff.mjs --to codex` | Exit 0. The packet and sidecar appeared under the nested child projection. The sidecar preserved both canonical phase IDs and referenced the independently located bound contract. All three method reference file hashes and the held-out calibration hash matched an independent read. Sidecar SHA-256 was `c4a206c0027c671646091d0627d84862ce4b5286c6ead2e740aa3f3d051af399`. |
| Fresh receiver process running `prometheus kbd --path <project> phase disposition --id nested::recovery --json` | The signed disposition equaled the pre-handoff and original B4 results. Revision remained 14 and both scenarios remained BLOCKED. The receipt files, boundary evidence and saved Cucumber report retained their original hashes. Budget consumption remained two tool calls, one minute and zero repairs or no-progress events. |

The transfer started zero restore operations, loopback requests or scenario reruns. No terminal closure or successor appeared. This qualifies the nested CLI handoff to the Codex target and fresh native receiver readback. Interactive harness sessions, browser and Windows execution remain unexercised.
