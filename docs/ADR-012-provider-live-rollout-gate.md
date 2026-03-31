# ADR-012: Per-Provider Live Rollout Gate

## Status

Accepted

## Context

Flaude already had a global `mock` versus `live` runtime switch. That was enough for early integration work, but it was not specific enough for staged launch. Operators needed a way to expose a provider in the catalog, keep the UI honest about readiness, and still fail closed until that provider was explicitly approved for live managed traffic.

## Decision

Introduce a per-provider live rollout gate on top of the existing global runtime mode.

- `FLAUDE_LIVE_PROVIDER_ALLOWLIST` is the operator-facing control surface.
- The allowlist is comma-separated and parsed by API and worker config.
- Providers can remain visible in the catalog while returning `rollout_disabled`.
- Runtime readiness now reports both `rolloutEnabled` and a dedicated `rollout_disabled` reason instead of overloading `missing_credentials` or mock-mode copy.
- The default managed live rollout posture is OpenAI-first unless an explicit allowlist is provided.
- Workspace BYOK remains supported, but live callable posture still has to pass rollout and readiness checks.

## Consequences

Positive:

- Live rollout can be staged provider by provider without lying to the mobile client.
- Operators can distinguish mock mode, missing credentials, BYOK-only posture, and rollout gating.
- The provider catalog is safer for beta launch because visible does not imply callable.

Negative:

- Rollout posture now depends on one more environment contract that has to be kept aligned between API and worker.
- A bad allowlist can make providers appear unexpectedly staged off until operators inspect runtime posture.
- Cross-provider parity remains intentionally incomplete; the UI must keep explaining capability and billing differences.

## Follow-up

- Add a stronger operator checklist for allowlist drift during deploys.
- Consider a fuller feature-flag or experimentation system only if staged rollout needs to move beyond environment-level control.
