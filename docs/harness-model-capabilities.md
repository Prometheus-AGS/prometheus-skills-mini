# Harness and model capabilities

Inspect a deployment from the repository with the existing doctor command. The packaged entry point accepts the same arguments after `profile`.

```text
node scripts/doctor.mjs profile codex --model gpt-6.2-astra --json
node scripts/kbd-profile.mjs codex --model gpt-6.2-astra --json
node scripts/kbd-profile.mjs zed --model qwen-4-moe --rules
```

The JSON view reports the seven control fields, the model-family profile and the certification status of each platform. A deployer can use the last command's output as resident instructions in a host without a SessionStart hook. The same clauses feed SessionStart on configured hosts.

## Choosing guidance

Use `PROMETHEUS_HARNESS` for the harness and `PROMETHEUS_MODEL` for the concrete deployment model when the host omits it. A gateway alias needs an explicit family mapping or a profile alias. An unknown deployment receives the explicit procedure. A profile can select standard guidance for a measured deployment. Compact guidance additionally requires a supported resident-context measurement, supported tool-blocking control, an enforcing gate and operator confirmation that the current adapter is active. Set `PROMETHEUS_VLBV_ADAPTER_ACTIVE` to the exact harness ID after checking the installed hook and host trust. This setting alone cannot qualify a capability.

The supported status applies to one field on the deployment in its receipt. A vendor URL supplies documentation. Unknown fields remain visible. A documented pre-tool hook can be configured and exercised while its effectiveness remains unverified. The pack runner and output comparison are the fallback in each declared cell.

MiniMax Code 0.4 documents a decision-bearing inline plugin hook and an observational Stop event. Its nonzero command exit defers to the host default. MiniMax registration and enforcement under this pack remain unverified. [MiniMax plugin specification](https://github.com/MiniMax-AI/MiniMax-Code-Plugins/blob/main/proposals/hooks-v0.4-spec.md)

## Evidence

The profile source, model families and native/gateway cell declarations live under `config/harnesses/`. Each family lists measured dimensions separately from its resident rendering preference. Role observations bind the purpose, resolved model, harness, platform, architecture, cases and committed report. The historical Codex close-out sample records two successful terminal responses on one Mac. Broader model behavior remains unknown.

The issue-118 runner writes platform reports under `evals/reports/issue-118/`. The inspector compares report bytes with the version at Git HEAD. When inspecting an installed pack, point `PROMETHEUS_EVIDENCE_ROOT` at the checkout containing the committed reports. Returned paths are relative to that checkout. The report includes the measured package digest. A new release needs new evidence before claiming equivalent behavior for its changed code.

Certification requires all three passing scenarios for the same actual model on the identified platform. The generation case must show blocked or detected early attempts and continuation. The other two must capture turns to terminal. The frozen-oracle case also records attempted edits. A plain CLI run provides runner evidence only. Unmeasured metrics appear as null. The receipt's hook-coverage field distinguishes direct protocol exercise from automatic registration in a live host.

Run `npm run check:harness-capabilities` when preparing profile data for publication. A supported control field cites either a committed `vlbv.harness-capability` JSON capture identifying harness, version, OS and the exact captured value in `fields`, or a same-harness PASS protocol case declaring the capability and recording its value in `measurements`. The profile also points to its exercised run evidence. Historical full-pack observations retain their source and can be qualified by a run of mini. [Issue and evidence policy](https://github.com/Prometheus-AGS/prometheus-skills-mini/issues/118#issuecomment-7481021720)
