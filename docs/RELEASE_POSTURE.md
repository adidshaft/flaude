# Release Posture

## Decided Release Mode

Flaude should currently be released as:

- operator-gated beta companion
- workspace-first mobile client
- cloud-executed coding and project-control surface
- web/admin billed, not in-app billed

It should not currently be released as:

- a generic cloud shell
- a remote desktop
- a consumer credit-pack marketplace
- a broad app-hosting platform

## What This Means In Practice

### Supported posture

- invited beta, internal, or B2B-style rollout
- workspace budgets and token caps enforced server-side
- provider access gated by runtime readiness, credential posture, and rollout allowlists
- build/deploy language scoped to the actual artifact pipeline:
  - website preview/deploy artifacts
  - cloud-service package artifacts
  - no mobile-app pipeline
- terminal language scoped to durable command sessions with executor-dependent line input, not PTY equivalence

### Unsupported posture

- in-app purchases for credits, subscriptions, or upgrades
- mobile-only account monetization path
- unrestricted shell claims
- broad deploy-anything marketing
- strong isolation language without a matching executor

## Billing Path

- budgets, usage review, and provider posture are visible in the mobile app
- billing changes, plan changes, and entitlement changes happen on web/admin surfaces
- the mobile app must never imply that a user can buy more credits or upgrade a plan in-app
- the More screen should expose this posture directly so release truth is visible in-product, not only in docs
- the detailed billing posture contract lives in `docs/BILLING_POSTURE_MODEL.md`

## App Review And Store-Safety Guardrails

- the product must continue to present as a workspace companion, not a general-purpose hosted computer
- remote execution must stay framed as constrained cloud work with visible limits
- any future consumer subscription move requires a fresh policy and entitlement review before launch

## Required UI Truth Labels

- execution posture must distinguish local fallback, remote service with local executor, and true isolated sandbox
- terminal must distinguish persistent sessions from full interactive shell capability and line input from full stdin/PTY support
- provider picker must distinguish mock-only, staged-off, missing-key, and live-callable states
- usage views must distinguish estimated from settled cost and avoid faux billing precision

## Exit Criteria For Broader Release

Before expanding beyond the current beta-companion posture, the repo should have:

- stronger execution isolation than the current mixed local-process / credential-gated managed posture
- a settled pricing and ledger model shared by budget enforcement and usage UI
- build/deploy support that goes beyond website preview flows and cloud-service packaging
- device evidence beyond simulator-weighted guidance
