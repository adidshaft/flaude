# Launch Cleanup Plan

Status: rebaselined on 2026-04-02 after auth, deletion, billing-truth, and AI-disclosure implementation landed.

## Goal

Finish Flaude as a truthful invited-beta launch candidate by verifying the integrated work, reducing remaining product noise, and keeping launch claims narrower than the backend and policy posture can support.

## Locked decisions

- Keep invited and operator-gated beta posture.
- Keep BYOK-first default posture.
- Keep billing and entitlement changes outside the app.
- Do not implement self-serve in-app purchase in this cycle.
- Keep the mobile launch auth posture email/password only.
- Treat in-app account deletion as required because account creation exists in-app.
- Treat first-use AI provider disclosure as required for the current product and policy posture.

## Rebased workstreams

### 1. Docs and compliance truth pass

- refresh [docs/STORE_COMPLIANCE_AUDIT.md](/Users/amanpandey/projects/flaude/docs/STORE_COMPLIANCE_AUDIT.md) so it describes the implemented branch, not the pre-integration baseline
- refresh [docs/LAUNCH_CLEANUP_PROGRESS.md](/Users/amanpandey/projects/flaude/docs/LAUNCH_CLEANUP_PROGRESS.md) with what landed, what was narrowed, and what still depends on ops
- keep [docs/AUTH_MODEL.md](/Users/amanpandey/projects/flaude/docs/AUTH_MODEL.md), [docs/AI_DISCLOSURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/AI_DISCLOSURE_MODEL.md), and [docs/BILLING_POSTURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/BILLING_POSTURE_MODEL.md) aligned with the actual implementation

### 2. Verification baseline repair

- keep the repaired mobile test baseline green
- keep rendered verification aligned with the current auth, chat, CLI, and usage UI
- keep the vector-icon test harness and list-render fixes in place

### 3. Auth and legal integration follow-through

- keep the mobile sign-in surface email/password only and truthful about that posture
- keep visible Privacy Policy and Terms links on auth and account surfaces
- keep the Account Deletion route visible on the auth surface and documented in the Privacy Policy
- keep the in-app deletion flow working and documented
- call out the remaining release-environment dependency: the deployed API host, support mailbox, and store metadata must stay aligned with the published legal routes

### 4. AI disclosure integration follow-through

- keep the first live provider send blocked behind explicit disclosure
- keep the disclosure review state visible later in-product
- document that persistence is server-backed per user, workspace, and provider, with a local cache for restore

### 5. Billing posture cleanup

- keep usage visibility
- keep operator-admin plan and credit truth
- remove any lingering self-serve purchase implication
- keep admin-heavy wording from reading like a consumer purchase path

### 6. Product cleanup

- keep the best overhaul gains
- trim non-essential wording
- reduce `More` density where it still feels like internal control-plane plumbing

## Surface-specific follow-through

### Sign-in

- keep the compact auth card
- keep email/password and legal links in one truthful surface
- keep the invited-beta framing calm and compact

### Home

- preserve current hierarchy
- watch return-to-work ordering so the product does not drift back toward terminal-first framing

### Chat

- preserve compact composer and thread controls
- keep first-send disclosure explicit
- keep disclosure review tied to real provider posture

### CLI

- preserve durable-session truth
- keep rendered verification aligned with the current session UI

### Projects

- preserve scope truth
- trim repeated helper copy where it does not add user value

### Usage

- keep settled-versus-estimated clarity
- keep no-IAP posture explicit

### More

- keep provider and release posture truth
- keep legal, deletion, and disclosure review entry points
- continue reducing operator-density before any broader rollout

## Remaining exit bar

By the end of this cycle:

- `pnpm typecheck` passes
- `pnpm test` passes
- `pnpm build` passes
- invited-beta posture remains truthful across docs and UI
- auth flow is email/password only and visibly so
- privacy, terms, deletion, and AI disclosure surfaces are present
- no surface implies in-app purchase or unsupported consumer launch
- remaining ops prerequisites are explicit rather than hidden
