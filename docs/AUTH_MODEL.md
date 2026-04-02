# Auth Model

## Current Auth Posture

Policy check date: 2026-04-02.
Official sources checked:
- Apple App Review Guidelines 4.8, which requires an equivalent login option when an app uses a third-party or social login service to set up or authenticate a primary account.
- Google Play User Data policy, which requires transparent user-data handling plus a privacy policy link in Play Console and within the app.

Flaude currently supports:

- email and password sign-in for the invited-beta fallback path
- Sign in with Apple on iOS when the backend is configured for it
- Google Sign-In when the backend is configured for it

The sign-in surface stays compact and explicit:

- the app shows Apple and Google first
- email/password remains available as the truthful fallback
- the auth screen includes visible Privacy Policy and Terms of Service links

## Truthful Mobile Behavior

- Apple sign-in is offered on iOS alongside Google Sign-In so the iOS auth surface remains App Store-defensible under guideline 4.8.
- Google sign-in is only treated as available when the backend auth provider route reports it as configured.
- If provider auth is not configured for a build, the app keeps the provider buttons visible but disables the path and tells the user to continue with email/password.
- Sign-in state records the auth method used so the rest of the app can describe the current session honestly.

## Backend Flow

When provider auth is configured:

- the mobile app requests an external identity token from Apple or Google
- the API verifies the token against the provider JWKS and configured audience
- the API resolves an existing user by provider subject, then by email if needed
- if no matching user exists, the API creates a new invited-beta user and links the identity
- the API returns the same workspace session shape used by email/password auth

## Config Inputs

The current implementation expects launch-time auth configuration to provide:

- Apple sign-in audience
- Apple JWKS URL
- Google sign-in audience list
- Google JWKS URL
- Privacy Policy URL
- Terms of Service URL

## What Is Still Blocked

- if the backend audiences are unset, provider sign-in stays disabled and the app falls back to email/password
- this repo still treats the launch posture as invited beta, not a public consumer auth funnel
- billing and entitlement changes remain outside the mobile auth surface
- the in-app deletion flow now exists, but the published Privacy Policy still needs to include the outside-the-app deletion route required for store review
