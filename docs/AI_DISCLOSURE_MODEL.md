# AI Disclosure Model

Status: baseline model for the 2026-04-02 launch-readiness cycle.

## Decision

Implement a blocking first-use disclosure before the first provider-backed AI request leaves the app.

## Why this is required for this cycle

Apple's App Review Guidelines checked on 2026-04-02 state that:

- apps may not use, transmit, or share personal data without first obtaining permission
- apps must provide access to information about how and where the data will be used
- apps must clearly disclose sharing with third parties, including third-party AI, and obtain explicit permission before doing so

Google Play's User Data policy checked on 2026-04-02 states that:

- when data access, use, or sharing is outside reasonable user expectation, the app must provide an in-app prominent disclosure and affirmative consent before collection starts

For Flaude, user prompts, attached context, and project-related text can be sent to external AI providers. That is material enough that relying only on a privacy-policy link is too weak for launch.

## Product truth to preserve

- provider identity can vary by workspace and thread
- some workspaces are BYOK and some may use platform-managed credentials
- some provider routes may still be mock-only or staged off

## Minimum disclosure content

- that the prompt and included context will be sent to an external AI provider
- whether the current send is using a named provider or a provider class when the exact provider cannot be fixed yet
- whether the path is workspace BYOK or platform-managed when known
- where the user can review the privacy policy

## UX constraints

- block only before the first provider-backed send
- do not show the blocking gate for mock-only sends
- persist acceptance so users are not forced through it on every turn
- keep a later review path available in-product

## Data model direction

- the current implementation stores the accepted disclosure server-side per user, workspace, and provider
- the mobile client still caches the accepted state locally so restore and reconnect flows do not need to rediscover it from scratch
- the `More` surface exposes a compact review state for providers that still need first-use disclosure acceptance
- this is a server-backed acknowledgment record, not a broader legal-consent ledger
- if provider posture changes materially, the app may need to request refreshed consent
