# Launch Cleanup Progress

## Baseline

Status: phases 115 through 122 integrated on 2026-04-02.

## Phase log

### Phase 115: End-to-end launch and compliance audit

Status: completed

What changed:

- created and refreshed [docs/STORE_COMPLIANCE_AUDIT.md](/Users/amanpandey/projects/flaude/docs/STORE_COMPLIANCE_AUDIT.md)
- created and refreshed [docs/LAUNCH_CLEANUP_PLAN.md](/Users/amanpandey/projects/flaude/docs/LAUNCH_CLEANUP_PLAN.md)
- locked the invited-beta companion billing decision for this cycle
- recorded verified Apple and Google policy checks dated 2026-04-02

Why it improves launch readiness:

- the branch now makes policy and product decisions explicit instead of leaving them implied

### Phase 116: Verification and regression reconciliation

Status: completed

What changed:

- repaired the mobile Vitest baseline
- aligned rendered verification with the current sign-in, chat, and CLI UI
- kept the shared icon-test stub and list-render fixes that stopped recent test drift

Why it improves launch readiness:

- the current UI and the automated evidence now match again

### Phase 117: Auth narrowing and legal surface

Status: completed

What changed:

- narrowed the mobile launch auth posture to email/password only
- removed Apple and Google sign-in from the mobile auth surface and client config
- kept visible Privacy Policy, Terms of Service, and Account Deletion links on auth
- kept the session state honest for the current password-only launch posture

Why it improves launch readiness:

- the auth surface now matches the narrower mobile launch decision instead of implying a social-login posture we are not shipping

### Phase 118: AI disclosure and consent flow

Status: completed

What changed:

- added a blocking first-use disclosure before the first live provider-backed send
- persisted acknowledgment by workspace and provider on-device
- exposed provider disclosure review state from `More`

Why it improves launch readiness:

- third-party AI sharing is now explicit at the moment it matters instead of being buried in policy text

### Phase 119: Billing posture cleanup

Status: completed

What changed:

- tightened billing copy in Usage, More, and shared helpers
- kept usage visibility while removing self-serve purchase implications
- kept operator-managed billing posture explicit in docs and tests

Why it improves launch readiness:

- the app no longer reads like a hidden consumer checkout path

### Phase 120: Product cleanup and code cleanup

Status: completed

What changed:

- simplified auth copy to workspace-first, email/password language
- added account legal and deletion access to `More`
- renamed admin-heavy sections so operator controls read more explicitly as operator-admin

Why it improves launch readiness:

- the touched surfaces now tell the truth with less rollout noise

### Phase 121: Launch-constraint and truth pass

Status: completed

What changed:

- rechecked invited-beta posture, BYOK-first posture, constrained CLI truth, billing truth, and auth/compliance posture across UI and docs
- kept no-IAP and non-remote-desktop framing explicit

Why it improves launch readiness:

- the app and docs now line up more closely on what Flaude is and is not

### Phase 122: Final launch-readiness audit

Status: ready for merge

What changed:

- refreshed launch docs, testing notes, and the RC checklist to match the integrated branch
- kept the remaining non-code blockers explicit

Remaining blockers:

- published legal pages still need to be deployed at the configured external URLs
- the outside-the-app deletion route now has repo-owned config and copy behind it, but still needs production publication
- disclosure persistence is now server-backed, with a local restore cache retained for calmer reconnects
- real-phone validation still needs to be executed against the explicit manual matrix in `docs/TESTING.md`

## Current assessment

Flaude is now launch-ready for the invited-beta companion posture in code and repo shape, with explicit operational follow-through still required before store submission. The mobile launch auth posture is email/password only.
