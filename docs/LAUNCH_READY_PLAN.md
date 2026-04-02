# Launch Ready Plan

Status: updated on 2026-04-02 from the current repo truth.

## Goal

Make Flaude launch-clean for the current invited-beta companion posture without overstating capability, billing maturity, or auth posture.

## Current Truth

- The product path is still correct: mobile-first AI workspace, not a generic remote desktop.
- The Gemini/UI-overhaul improvements are real and worth keeping.
- The repo now has one clear mobile auth decision: email/password only.
- The remaining launch-truth drift is mostly in older docs and leftover helper text.
- Billing remains outside the app.
- The app should stay operator-gated and invite-led.

## Workstreams

### 1. Auth truth alignment

- Keep the mobile launch posture email/password only and align UI, config, tests, and docs to it.
- Remove any stale social-auth assumptions from docs, configs, and helper text.
- Treat provider auth as dormant backend capability unless the launch posture changes again later.

### 2. Surface cleanup

- Keep the compact shell, thread-level provider/model choice, `Planning / Fast`, focused compose, durable CLI, and project-root truth.
- Trim repeated helper copy and operator-heavy explanation.
- Remove any wording that implies unrestricted shell, deploy-anything, or in-app billing.

### 3. Verification repair

- Reconcile rendered mobile tests with the current intended UI.
- Keep `pnpm typecheck`, `pnpm test`, and `pnpm build` as the gating bar.

### 4. Docs and posture cleanup

- Update launch docs so they describe the current implementation, not the previous auth story.
- Keep legal, deletion, AI disclosure, and billing posture truthful and visible.

## Launch Bar

Flaude is ready to move toward invited-beta launch only when:

- the auth story is internally consistent
- the surfaced product claims match the backend truth
- the current UI reads like a real mobile workspace, not an internal beta shell
- the verification baseline is green again
