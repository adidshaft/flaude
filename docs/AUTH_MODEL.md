# Auth Model

Status: baseline model for the 2026-04-02 launch-readiness cycle.

## Supported auth methods for this cycle

- email and password
- Sign in with Apple
- Google Sign-In

## Why this shape

- email and password remains useful for invite-based beta onboarding and review access
- Google Sign-In improves onboarding speed
- Sign in with Apple is required when Google Sign-In is offered on iOS for the primary account unless an Apple exception clearly applies, and Flaude does not currently fit a clean exception

## Required auth-adjacent surfaces

- Privacy Policy link on sign-in
- Terms of Service link on sign-in
- in-app account deletion initiation
- auth state that survives app restart and workspace restore

## Current implementation gaps to close

- backend social-auth exchange endpoints
- native Expo config for Apple and Google auth
- identity-linking flow for returning users
- account-deletion backend and UI

## Account deletion requirement

Because Flaude supports in-app account creation, the launch-ready auth model must include:

- a readily discoverable in-app delete-account entry point
- deletion or clearly explained retention handling
- an outside-the-app deletion route documented in the privacy policy

## Launch posture constraints

- no auth path should imply self-serve billing
- auth copy should describe Flaude as a mobile-first AI workspace
- auth should preserve invited-beta and workspace activation truth
