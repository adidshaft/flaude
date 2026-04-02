# Auth Model

## Current Auth Posture

Policy check date: 2026-04-02.
Official sources checked:

- Apple App Review Guidelines, last updated February 6, 2026
- Google Play User Data policy
- Google Play Payments policy

Flaude's current mobile launch posture is email/password only.

- the sign-in surface is invite-only and workspace-first
- the mobile app presents email and password as the only launch sign-in path
- the auth surface keeps Privacy Policy, Terms of Service, and Account Deletion links visible
- provider auth routes still exist in the backend, but they are not part of the current mobile launch posture

## Truthful Mobile Behavior

- the app records password sign-in for the current launch posture
- the sign-in surface does not expose Apple or Google buttons
- the account summary surfaces describe the current session as email/password based
- older persisted auth-method values are normalized away from provider-specific launch language in the current mobile UI

## Backend Flow

- `POST /v1/auth/login` and `POST /v1/auth/register` remain the supported mobile launch flows
- the API still contains Apple and Google provider routes, but the mobile launch no longer depends on them
- if provider auth is reintroduced later, it should be treated as a fresh launch decision with a new policy review

## Config Inputs

The current mobile auth surface expects:

- Privacy Policy URL
- Terms of Service URL
- Account Deletion URL

It does not require:

- Apple sign-in audience
- Google sign-in audience list
- Expo provider-auth plugins or session handlers

## What Is Still Blocked

- the published Privacy Policy still needs to be deployed at the configured external URL
- billing and entitlement changes remain outside the mobile auth surface
- the repo still treats the launch posture as invited beta, not a public consumer auth funnel
