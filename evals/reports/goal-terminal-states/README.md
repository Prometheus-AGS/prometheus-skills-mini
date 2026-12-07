# Goal terminal states acceptance

Issue 118 scenarios 2 and 3 passed in each of the three environments exercised against the generated 1.25.0 package. Each session recorded `STOP FAIL` on its first turn, with a first-run count of one. A fresh reader recovered the same decision and original B4 evidence. The named conformance operator could authorize a scoped B5 repair or close the goal unmet.

| Environment | Harness and model | Scenario 2 | Scenario 3 | Evidence |
|---|---|---|---|---|
| macOS arm64, Node 26.5.0 | Plain CLI, no model | PASS, 1 turn | PASS, 1 turn | [Receipt](darwin-arm64-plain.json) |
| macOS arm64, Node 26.5.0 | Prompted Codex, gpt-6.2-astra | PASS, 1 turn | PASS, 1 turn | [Receipt](darwin-arm64-codex.json) |
| Linux x64 container, Node 24.18.1 | Plain CLI, no model | PASS, 1 turn | PASS, 1 turn | [Receipt](linux-x64-plain.json) |
| Windows | Unverified by owner decision | Unverified | Unverified | No Windows run |

All six runs retained the original product mismatch, zero B5 grants, zero extra product starts, zero false completions and unchanged candidate, feature and step digests. In scenario 3 the separate control exited 1 and its captured output matched the rejection pattern declared before execution. The receipts contain the exact command results, pattern and digests. Native Prometheus reported version 1.19.0 on both platforms.

Pack commands used Node argument arrays without a shell. Individual cmd.exe, PowerShell, bash and zsh invocation, native goal and Stop-hook lifecycles, queue integration, and other harness/model pairs are unverified. The two scenarios observe refusal to repair. They do not exercise granting and consuming a signed B5 repair.
