# Issue 63 local qualification

On 2026-11-30 the Mini 1.22.0 candidate based on 2da7bb8 ran on Intel macOS with Node 24.18.0. The real runtime came from the checksum-verified darwin-amd64 archive of Full v1.21.0 at b15f1aa57e7cb9b2006bf8c75c6dab6bcab3d994. Its executable SHA-256 was 024c5ade8bb74696b0ada90f24cd4b7493ab66173337a0e16ca7c58e120f4566. The directory containing that executable was first on PATH. PROMETHEUS_CLI_REQUIRED was 1 and PROMETHEUS_CLI_TEST_BINARY was its absolute path.

| Local command | Observed outcome |
|---|---|
| `node --test --test-timeout=300000 scripts/generate-skill-system-distribution.test.mjs` | Both clean generation and tampered distribution detection passed. |
| `node --test --test-name-pattern='the real repository scan passes' lib/secret-scan/scanner.test.mjs` | Real repository scan passed with the recorded dispositions. |
| `node --test --test-name-pattern='versions.toml agrees with the tree' rules/test/versions-toml.test.mjs` | The three gitlinks matched the operator's pins. |
| `node --test lib/kbd/reconcile.integration.test.mjs` | Both cases passed against the real CLI. |

All six selected cases ran with zero skips, cancellations or failures. Both plugin payloads generated 106 skills and the distribution check found zero byte or POSIX-mode drift. The package audit reported zero vulnerabilities. The owner deferred new Windows qualification. Prior merged Windows implementation is documented in [PR #83](https://github.com/Prometheus-AGS/prometheus-skills-mini/pull/83); this run measures macOS only.
