# Launch Cleanup Plan

Status: created for phases 115 through 122 on 2026-04-02.

## Goal

Move Flaude to a truthful invited-beta launch candidate by closing auth, legal, disclosure, billing-posture, and repo-cleanup gaps without widening the product claim.

## Decisions already locked

- Keep invited and operator-gated beta posture.
- Keep BYOK-first default posture.
- Keep billing and entitlement changes outside the app.
- Do not implement self-serve in-app purchase in this cycle.
- Add Google Sign-In only together with Sign in with Apple on iOS.
- Treat account deletion as launch-critical because account creation exists in-app.
- Treat first-use AI provider disclosure as required for the current product and policy posture.

## Workstream order

### 1. Compliance and docs lock

- create and maintain:
  - [docs/STORE_COMPLIANCE_AUDIT.md](/Users/amanpandey/projects/flaude/docs/STORE_COMPLIANCE_AUDIT.md)
  - [docs/LAUNCH_CLEANUP_PROGRESS.md](/Users/amanpandey/projects/flaude/docs/LAUNCH_CLEANUP_PROGRESS.md)
  - [docs/AUTH_MODEL.md](/Users/amanpandey/projects/flaude/docs/AUTH_MODEL.md)
  - [docs/AI_DISCLOSURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/AI_DISCLOSURE_MODEL.md)
  - [docs/BILLING_POSTURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/BILLING_POSTURE_MODEL.md)

### 2. Verification baseline repair

- fix current mobile test failures
- remove rendered-verification drift caused by recent UI changes
- fix the vector-icon test environment break in [apps/mobile/src/components/work-context.test.tsx](/Users/amanpandey/projects/flaude/apps/mobile/src/components/work-context.test.tsx)
- fix list-render test warnings in [apps/mobile/src/components/primitives.tsx](/Users/amanpandey/projects/flaude/apps/mobile/src/components/primitives.tsx)

### 3. Auth expansion

- add Apple Sign-In
- add Google Sign-In
- keep email/password for current invited-beta usability
- add backend social-auth session exchange and identity linking
- keep workspace activation coherent after any auth method

### 4. Legal and deletion surface

- add Privacy Policy and Terms links on sign-in
- add auth-adjacent legal access elsewhere in-product
- add in-app account deletion initiation and supporting backend path

### 5. AI disclosure gate

- intercept first provider-backed send before the request leaves the app
- disclose third-party provider sharing in compact language
- store consent per user and workspace posture
- expose later review of consent state without blocking every send

### 6. Billing posture cleanup

- narrow any self-serve purchase implication
- keep usage visibility
- keep operator-admin plan and credit truth
- reduce billing copy or controls shown to non-operator users where it reads as control-plane plumbing

### 7. Product and repo cleanup

- simplify auth copy to mobile-workspace posture
- trim non-essential internal wording on touched surfaces
- keep the best overhaul gains and remove decorative or explanatory noise that weakens truth

## Surface-specific cleanup targets

### Sign-in

- replace terminal-first copy with workspace-first copy
- add Apple, Google, email, and legal links in one compact auth card
- add deletion/help posture

### Home

- preserve current hierarchy
- remove any copy that reads like internal rollout jargon

### Chat

- preserve compact composer and thread controls
- restore missing truth cues where the recent UI overhaul removed them
- gate first provider-backed send on disclosure acceptance

### CLI

- preserve durable-session truth
- keep rendered verification aligned with the current session UI

### Projects

- preserve current scope truth
- trim repeated helper copy where it does not add user value

### Usage

- keep settled-versus-estimated clarity
- keep no-IAP posture explicit

### More

- keep provider and release posture truth
- narrow or hide heavy operator-only billing/admin detail for non-operators
- add account deletion and disclosure review entry points

## Commit checkpoints

1. compliance and audit docs
2. test and rendered-verification baseline repair
3. auth expansion plus legal links plus deletion
4. AI disclosure flow
5. billing posture cleanup
6. final launch-readiness pass

## Exit bar

By the end of this cycle:

- `pnpm typecheck` passes
- `pnpm test` passes
- `pnpm build` passes
- invited-beta posture remains truthful across docs and UI
- auth flow is Apple and Google defensible
- privacy, terms, deletion, and AI disclosure surfaces are present
- no surface implies in-app purchase or unsupported consumer launch
