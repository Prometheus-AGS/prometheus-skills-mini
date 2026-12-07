# Harness and model capability evidence

## Why

Issue #118 reports that documentation about blocking tools and stopping a session has been conflated with measured behavior across harnesses. The same addendum requests comparable terminal outcomes and independently routed checkers for both native and gateway model deployments.

## What Changes

- Declare harness control surfaces, their limits and field-specific sources. Add the MiniMax Code, Qwen Code, MiMo Code and Goose profiles.
- Track measured model dimensions independently from harness controls. Describe certification for a specific harness, family and platform.
- Select resident guidance from one rule source and extend existing team model selection with measured role performance and checker independence.

## Capabilities

### New Capabilities

- `harness-model-capabilities` covers runtime controls, model measurements, resident guidance and certification cells.

### Modified Capabilities

- `agent-team-management` gains purpose-specific ranking and maker/checker family selection within existing model policy.

## Impact

The existing profile evidence gate, doctor, session-start hook, team model runtime and packaged configuration consume these additions. All decisions use local data and preserve offline operation. [Issue and addendum](https://github.com/Prometheus-AGS/prometheus-skills-mini/issues/118#issuecomment-7481021720)
