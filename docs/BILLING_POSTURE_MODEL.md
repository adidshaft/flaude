# Billing Posture Model

Status: baseline model for the 2026-04-02 launch-readiness cycle.

## Decision

Flaude stays on the invited-beta companion posture for this cycle.

That means:

- no in-app purchase
- no self-serve subscription flow
- no credit-pack purchase flow
- no web checkout CTA inside the app
- usage, budgets, plan posture, and managed-credit status may remain visible
- billing and entitlement changes stay on web or operator-admin paths

## Why this is the correct path now

- it matches the current backend truth
- it matches the current release and monetization docs
- it is the narrower store-policy posture under Apple's companion and enterprise-service rules and Google's payments policy
- it avoids pretending Flaude is already a consumer-managed SaaS product

## UI consequences

- keep usage visibility in [apps/mobile/app/(tabs)/usage.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/usage.tsx)
- keep release posture truth in [apps/mobile/app/(tabs)/more.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/more.tsx)
- remove or narrow any wording that suggests the user can buy more inside the app
- keep operator billing controls clearly role-gated

## Not in scope for this cycle

- StoreKit purchase flow
- Google Play Billing purchase flow
- US-only alternative billing enrollment path
- self-serve plan management

## Revisit condition

Only revisit this decision if the product truth changes to a real in-app self-serve digital-goods posture and the repo includes the matching purchase, entitlement, support, refund, and compliance implementation.
