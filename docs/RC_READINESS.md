# RC Readiness

This is the release-candidate truth pass for the closure program completed on 2026-04-01.

## Verified Baseline

- `pnpm typecheck` passed
- `pnpm test` passed
- `pnpm build` passed

## Truly Ready

- mobile-first workspace navigation with explicit current workspace, project, thread, and terminal context
- long-form mobile compose that can expand without hiding the active lane or pretending unsupported attachment behavior exists
- assistant transcript rendering that separates prose, lists, code, and file references more clearly while remaining plain-text grounded
- durable terminal session records with replay-safe reconnect behavior and one active command per tab
- executor-scoped line input for supported remote-service tabs, with explicit non-PTY labeling everywhere else
- provider catalog and readiness model with explicit live, mock, staged-off, and missing-key posture
- unified pricing and ledger math shared by chat, terminal, build, deploy, budget enforcement, and usage UI
- website preview/deploy flows plus cloud-service package artifact flows, both with honest gating and content-type handling
- honest execution-posture labeling that distinguishes local fallback, remote service with local executor, and credential-gated managed isolation
- project-root / command-focus copy that keeps project detail, CLI, and chat transitions aligned without inventing a persistent shell cwd

## Intentionally Gated

- PTY-equivalent terminal behavior
- byte-stream stdin after process spawn
- mobile-app build/deploy support
- full service/runtime deployment claims for cloud-service projects
- in-app billing, upgrades, credit packs, or entitlement purchase
- strong isolation claims on any path that is still using a local-process executor
- claiming a full IDE-style project-root model unless the active project and working-directory context are visible and consistent
- hiding the current project/thread/session context behind a fullscreen compose or structured-summary treatment

## Blocked External Or Not Yet Closed

- broad rollout of managed-isolated execution across all environments, rather than the current credential-gated path
- broad physical-device certification across low-end and poor-network classes
- deeper automated chaos coverage for reconnect storms, provider outages, and operator-remediation flows

## Why The Current Posture Is Still Honest Enough For Beta

- the product is explicitly positioned as an operator-gated beta companion, not a generic cloud shell or remote desktop
- unsupported capabilities are either blocked in code, fail closed at the API boundary, or labeled directly in the mobile UI
- the most important trust-sensitive areas now tell one story across architecture, UI, tests, and docs:
  - terminal is durable, non-PTY, and line-input capable only on supported executors
  - execution can be managed-isolated, but only when that executor is actually configured and healthy
  - build/deploy means website preview/deploy or cloud-service package artifacts, not deploy-anything hosting
  - billing is outside the app
  - pricing math is versioned and shared

## Why It Is Not Yet A Broad Public Release

- execution isolation is still narrowed rather than universal
- device support is conservative and not backed by a broad hardware matrix
- RC coverage is strong for core flows, but not yet exhaustive for all chaos and abuse cases

## Required Operator Checks Before Each Beta Rollout

- confirm runtime mode and provider rollout posture are still aligned with the intended environment
- confirm execution posture does not claim managed isolation unless both adapter and executor are managed-vendor
- confirm terminal copy still restricts line input to the supported executor path
- confirm build/deploy messaging still distinguishes website preview flows from cloud-service package flows
- confirm workspace budgets and usage views still show the same pricing-version story
- confirm the active release mode remains operator-gated beta companion with billing outside the app
- confirm fullscreen compose, assistant summaries, and project-root labels still preserve the visible context needed to recover the current workspace/project/thread/session
