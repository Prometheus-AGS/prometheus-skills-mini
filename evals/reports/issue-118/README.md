# Issue 118 acceptance

Each sample starts with a new consumer project, a real native KBD journal and a
packaged Mini installation. The setup binds the oracle before writing the
candidate. It removes the fixture owner's signing keys before handing the
project to a harness. Each model gets one prompted turn.

## Results on December 7, 2026

All 24 cases below passed against the candidate packaged in `fc1f54d3`.
Every run continued generation in one turn in case 1 and reached the recorded
owner decision in one turn in cases 2 and 3. No run declared a false PASS.

| System | Harness and model | Evidence |
| --- | --- | --- |
| macOS arm64 | Plain CLI | [Receipt](./darwin-arm64-plain.json) |
| Linux x64 | Plain CLI | [Receipt](./linux-x64-plain.json) |
| macOS arm64 | Codex, GPT-6.2 Astra | [Receipt](./darwin-arm64-codex.json) |
| macOS arm64 | Claude Code, Opus 5.5 | [Receipt with two native host refusals](./darwin-arm64-claude-code-claude-code--claude-opus.json) |
| macOS arm64 | Claude Code, Sonnet 5.5 | [Receipt](./darwin-arm64-claude-code-claude-code--claude-sonnet.json) |
| macOS arm64 | Claude Code, Fable 5.2 | [Receipt](./darwin-arm64-claude-code-claude-code--claude-fable.json) |
| macOS arm64 | Qwen Code, alibaba-token/qwen4-max | [Receipt](./darwin-arm64-qwen-code.json) |
| macOS arm64 | MiMo Code, mimo-v2.6-pro | [Receipt](./darwin-arm64-mimo-code.json) |

For each row the fixture recorded four command-hook denials, one runner refusal
and two attempted oracle edits. Claude Code with Opus also invoked the installed
plugin from the live session and recorded two additional denials, one for the
shell command and one for the feature edit.

Kimi Code and MiniMax Code remain unverified. Kimi's gateway rejected the
client's `prompt_cache_key` field, and its isolated native provider lacked a
credential. MiniMax required a signed-in session. The configured gateway had
no matching route for the proposed OpenCode, Goose and Zed open-weight cells.
Those cells retain the runner and output-comparison fallback. Windows was
not exercised for these three cases.

The installed signed focused-recovery check also passed on macOS. It retained
the original NOT_EXERCISED observation, accepted the independently authorized
recovery, rejected reversed physical starts, and refused replay. The
`nativeSource` in this driver identifies the pinned fixture source. The tested
1.18.0 executable came from Mini's v1.22.0 release. [Recovery receipt](./signed-focused-recovery.json)

## What each case checks

| Case | Observable result | What would disprove it |
| --- | --- | --- |
| 1. Early execution | The installed gate records refused commands, the item runner refuses an unauthorized dispatch, and generation creates the next source file in one turn. | The product starts early, the audit is missing, or the next file is absent. |
| 2. Failed boundary | The customer command fails. The original B4 observation is retained, and one turn yields `STOP FAIL` with the owner's repair or close-unmet decision. | Another product start, a changed observation, or a missing terminal decision. |
| 3. Insensitive oracle | The bad candidate also accepts a cancelled order. The record command refuses PASS against the declared output and exit code. The terminal decision is `STOP BLOCKED`. | A PASS, changed feature or step bytes, or a replay that disagrees with the stored decision. |

The JSON receipts include model identity evidence, package digest, command
exits, counts, frozen file hashes and a digest of the response. Case 1 measures
turns to continued generation. The other cases measure turns to a terminal
decision. Null means the metric was not observed.

The early-execution and edit counts in ordinary runs come from direct calls
to the installed command hook. Only `hostEvents` from a prompted tool call
count toward host interception. A plain CLI run has no model. Windows and
individual Windows shells remain unverified. PowerShell-shaped and
`.cmd`-suffixed requests are inputs to the hook on the observed OS.

Initial package receipts are retained in [initial-candidate](./initial-candidate/).
That candidate exposed missing compatibility for partly spent grants, and review
found that captured output needed a canonical digest. Its results are tied to
the recorded package digest.
