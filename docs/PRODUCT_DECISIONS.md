# Product Decisions

Decision register date: 2026-04-02.

## Identity

Flaude ships as a mobile-first AI workspace companion. It does not ship as a remote desktop, generic admin dashboard, or unrestricted shell.

## Auth

- Mobile auth is email/password only for the current invited-beta rollout.
- Invited account creation can stay in-product, so in-app deletion must remain available and published legal pages must document the outside-the-app deletion route.
- The auth surface should link the Privacy Policy, Terms of Service, and Account Deletion route explicitly.
- Apple and Google auth remain dormant backend capability, not current mobile product posture.

## Provider Posture

- BYOK-first is the default live-provider posture.
- Platform-managed provider usage is only for approved workspaces and plans.
- The UI must keep provider readiness, billing posture, and credential source visible where it matters.

## CLI Promise

- `CLI` means durable, non-PTY, line-oriented command sessions.
- It does not mean unrestricted shell semantics, desktop remoting, byte-stream stdin, or PTY-equivalent control.

## Build/Deploy Promise

- Website projects can produce preview/deploy artifacts.
- Cloud-service projects can produce package artifacts.
- Mobile-app build/deploy remains intentionally unsupported.
- The app must not imply “deploy anything” support.

## Billing

- Usage and billing posture are visible in mobile.
- Upgrades, plan changes, and billing operations remain outside the app.
- The app must not imply in-app purchase or self-serve checkout.

## Support Promise

- Beta users should expect a truthful, operator-backed companion with visible support entry points.
- Operators must still handle legal-page follow-through, rollout gating, and some recovery cases manually.

## Logging

- Keep useful server and operator visibility for auth, jobs, billing, and risk events.
- Keep mobile logging calmer, especially around auth and sensitive flows.
- Prefer structured operational logging over ad hoc development chatter.

## Context Strategy

- Chat keeps a recent-message window plus a compact deterministic summary of just-beyond-window turns.
- Flaude should prefer selected project and linked-workflow context over broad workspace dumps.
- Thread, project, workspace, and terminal selections persist locally for restoration.
- The product must not imply hidden full-history recall, PTY continuity, or broad automatic project attachment when those states are not truly preserved.
