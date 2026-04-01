# Launch Packaging

## Recommended Launch Package

Launch Flaude as:

- operator-gated beta
- workspace-first mobile companion
- BYOK-first by default
- managed-live enabled only for approved `pilot_managed`, `team_managed`, and enterprise workspaces
- operator-admin provisioned for plans and credits
- manual beta grants or invoice-backed provisioning, not self-serve app checkout

Do not launch Flaude yet as:

- in-app subscription product
- in-app credit pack product
- open self-serve consumer mobile SaaS

## Store Policy Baseline

### Apple

Official sources checked on 2026-04-02:

- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Apple Developer Program License Agreement Schedule 2 and 3](https://developer.apple.com/support/downloads/terms/schedules/Schedule-2-and-3-English.pdf)

Relevant current Apple rules from the guidelines checked on 2026-04-02:

- Guideline 3.1.1 says apps unlocking digital features or functionality in-app must use In-App Purchase.
- Guideline 3.1.3(c) allows enterprise-service apps sold directly to organizations to let enterprise users access previously purchased content or subscriptions.
- Guideline 3.1.3(f) allows a free stand-alone companion app for a paid web-based tool if there is no purchasing inside the app and no purchase calls to action outside the app.

Launch implication:

- the narrowest safe Apple posture is still companion-style access with billing outside the app
- consumer self-serve subscription inside the app should stay gated
- purchase CTAs inside the app should stay absent for launch

### Google Play

Official sources checked on 2026-04-02:

- [Google Play Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en)
- [Offering an alternative billing system for users in the United States](https://support.google.com/googleplay/android-developer/answer/16497028?hl=en)

Relevant current Google rules checked on 2026-04-02:

- the Payments policy says Play-distributed apps selling digital features or services must use Google Play Billing unless a listed exception or enrolled billing program applies
- the same policy says apps may not lead users to other payment methods unless the allowed program paths apply
- the US alternative billing page says developers using that path must enroll, integrate the required APIs, and that existing alternative billing outside the prior pilot must comply by January 28, 2026

Launch implication:

- a US-only alternative billing path exists, but it is operationally heavier than Flaude's current launch posture
- the safer current launch path is still no in-app consumer purchase flow
- if a future Google self-serve path is explored, it should be implemented as an explicit enrolled billing program, not as a quiet link-out hack

## Launch Recommendation

The cleanest near-term launch package is:

- invited beta
- B2B and team pilot
- TestFlight and closed-store distribution while billing remains operator-managed
- operator-admin workspace provisioning
- web/admin billing changes only
- no in-app purchase or in-app upgrade flow

The user-visible upgrade and payment paths should therefore stay:

- `beta_byok` -> no in-app upgrade path
- `pilot_managed` and `team_managed` -> operator-admin provisioning only
- `enterprise` -> contact-led or contract-backed provisioning

## Gated For Later

- self-serve web checkout linked from the app
- in-app consumer subscriptions
- in-app credit packs
- country-specific alternative billing programs
