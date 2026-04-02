# Auth Posture Decision

Decision date: 2026-04-02.
Policy sources checked on 2026-04-02:

- Apple App Review Guidelines, last updated February 6, 2026
- Google Play User Data policy
- Google Play Payments policy

## Decision

Flaude's mobile launch auth posture is email/password only.

## Why This Is The Right Launch Decision

- it matches the current UI instead of pretending Apple or Google sign-in are live on mobile
- it keeps the launch posture narrower and easier to defend for an invited-beta companion
- it avoids depending on third-party-login review exceptions that we do not need for this cycle
- it keeps the app truthful while the rest of the product remains operator-gated and billing-outside-the-app

## What Changed

- removed Apple and Google sign-in from the mobile sign-in surface
- removed the mobile Expo auth-session and Apple-auth dependencies
- removed the mobile API-client methods and tests that only existed for provider login
- kept Privacy Policy, Terms of Service, and Account Deletion links visible on the auth surface
- kept the invite-only beta framing intact

## What Remains True

- the API still has dormant Apple and Google auth routes for future use
- in-app account creation still means account deletion must remain available in-app
- the launch posture is still invited beta, BYOK-first, and billed outside the mobile app

## Remaining Risks

- published privacy/legal pages still need to be deployed at the configured external URLs
- the outside-the-app deletion route now exists in repo-owned config and docs, but still needs production publication
- older persisted sessions may still need a clean reauth cycle if they were created under the previous provider-auth launch posture
