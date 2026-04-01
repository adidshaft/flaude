# RC Readiness

This is the release-candidate truth pass for the closure program completed on 2026-04-01.

## Verified Baseline

- `pnpm typecheck` passed
- `pnpm test` passed
- `pnpm build` passed

## Truly Ready

- mobile-first workspace navigation with explicit current workspace, project, thread, and terminal context
- durable terminal session records with replay-safe reconnect behavior and one active command per tab
- provider catalog and readiness model with explicit live, mock, staged-off, and missing-key posture
- unified pricing and ledger math shared by chat, terminal, build, deploy, budget enforcement, and usage UI
- website-only build preview and deploy-artifact flows with fail-closed API gating for unsupported project types
- honest execution-posture labeling that distinguishes local fallback, remote service with local executor, and true managed isolation

## Intentionally Gated

- PTY-equivalent terminal behavior
- post-spawn stdin streaming
- non-website build/deploy support
- in-app billing, upgrades, credit packs, or entitlement purchase
- strong isolation claims on the local-process executor path

## Blocked External Or Not Yet Closed

- managed microVM-grade executor integration
- broad physical-device certification across low-end and poor-network classes
- deeper automated chaos coverage for reconnect storms, provider outages, and operator-remediation flows

## Why The Current Posture Is Still Honest Enough For Beta

- the product is explicitly positioned as an operator-gated beta companion, not a generic cloud shell or remote desktop
- unsupported capabilities are now either blocked in code, fail closed at the API boundary, or labeled directly in the mobile UI
- the most important trust-sensitive areas now tell one story across architecture, UI, tests, and docs:
  - terminal is durable but non-PTY
  - execution is narrowed but not fully isolated
  - build/deploy is website-only
  - billing is outside the app
  - pricing math is versioned and shared

## Why It Is Not Yet A Broad Public Release

- execution isolation is still narrowed rather than fully closed
- device support is conservative and not backed by a broad hardware matrix
- RC coverage is strong for core flows, but not yet exhaustive for all chaos and abuse cases

## Required Operator Checks Before Each Beta Rollout

- confirm runtime mode and provider rollout posture are still aligned with the intended environment
- confirm execution posture does not claim managed isolation unless both adapter and executor are managed-vendor
- confirm build/deploy messaging remains scoped to website projects
- confirm workspace budgets and usage views still show the same pricing-version story
- confirm the active release mode remains operator-gated beta companion with billing outside the app
