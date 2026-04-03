# Verification Model

Status date: 2026-04-03.

## Goal

Keep Flaude’s verification story truthful. A green rendered harness is useful, but it is not the same thing as reliable physical-device behavior.

## Verification Layers

### 1. Helper and unit coverage

Use for:

- context assembly
- replay and idempotency helpers
- copy and posture helpers
- route-selection and surface-state logic

Strength:

- fast and deterministic

Limit:

- does not prove touch, keyboard, focus, or modal behavior on-device

### 2. Rendered mobile harness

Use for:

- sign-in, Home, Chat, CLI, Usage, and More route sanity
- surface-level copy and state rendering
- dense-state and compact-layout regressions
- verifying that a screen tree can render under the intended mocked environment

Strength:

- catches route and component regressions that helper tests miss

Known limits:

- depends on an explicit test environment contract for Expo and React Native globals
- does not prove real keyboard behavior, real navigation gestures, native sheets, or platform IME quirks
- should not be treated as physical-device certification

### 3. Real-device validation

Use for:

- keyboard dismissal
- back navigation
- modal and sheet close behavior
- terminal input ergonomics
- support-share and mail-client fallbacks
- route recovery after backgrounding and interruption

Strength:

- closest to real invited-beta behavior

Limit:

- slower and manual, so it must stay documented and scoped

## Current Trust Rules

- `pnpm test` should be treated as the minimum repo gate, not the whole confidence story
- rendered failures are product-relevant because they often signal drift in screen-level assumptions
- rendered success does not authorize claims about device ergonomics on its own
- physical-device evidence must be recorded before claiming dependable mobile interaction quality for a release candidate

## Current Known Drift

- the mobile rendered suite has recently drifted around `__DEV__`, Expo module expectations, and `TurboModuleRegistry`
- those expectations should live in shared test setup rather than one-off local mocks where possible

## Release Rule

Do not describe Flaude as dependable on mobile unless:

- `pnpm typecheck`, `pnpm test`, and `pnpm build` all pass
- rendered verification is stable under the current mocked environment
- the real-device checklist in `docs/REAL_DEVICE_VALIDATION.md` has current findings recorded for the release candidate
