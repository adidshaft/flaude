# Monetization Strategy

This document defines Flaude's production-leaning monetization posture after the backend hardening cycle.

## Baseline Audit

As of 2026-04-02, the repo already has:

- a shared pricing registry in `packages/runtime/src/index.ts`
- a durable usage ledger in `packages/db/src/index.ts`
- server-side budget and token-limit enforcement in `apps/api/src/server.ts`
- workspace-scoped BYOK provider keys in `packages/db/src/index.ts`
- provider readiness and credential-source truth in `packages/runtime/src/index.ts`
- operator/admin workspace controls in `apps/api/src/server.ts` and `apps/mobile/app/(tabs)/more.tsx`
- mobile usage visibility in `apps/mobile/app/(tabs)/usage.tsx`

What is still missing at the start of this cycle:

- durable plan assignment
- durable billing status per workspace
- a credit-grant model above the usage ledger
- enforceable plan entitlements for BYOK versus platform-managed usage
- explicit operator billing controls beyond daily budget and token caps
- user-facing plan and billing posture in mobile surfaces
- a real launch packaging story beyond "billing is outside the app"

## Current Product Lane

The current implementation is closest to:

- hybrid in runtime capability
- operator-managed in launch posture
- workspace-billed in enforcement shape
- BYOK-first for the safest live launch path

It is not currently closest to:

- a consumer self-serve subscription product
- an in-app credit marketplace
- a pure managed-token SaaS with no BYOK posture

## Recommended Launch Default

Launch Flaude as:

- operator-provisioned workspace billing
- `beta_byok` by default
- managed-usage-enabled plans only for approved `pilot_managed`, `team_managed`, and enterprise workspaces
- web/admin or operator provisioning only for plan and credit changes

Do not launch Flaude yet as:

- self-serve consumer subscription inside the mobile app
- self-serve in-app credit packs
- a broad web checkout funnel linked from the app

## Commercial Rules

1. The workspace is the billing anchor.
2. Plans attach to workspaces, not individual chat threads.
3. Users keep per-thread model choice and `Planning` or `Fast`.
4. BYOK does not bypass workspace budgets, token caps, quotas, or operator controls.
5. Platform-managed live usage is a stricter entitlement than BYOK live usage.
6. Managed credits gate platform-managed live provider traffic, not every BYOK request.
7. Mobile surfaces can show plan, usage, and limit posture, but must not imply in-app purchase if the backend and store path are not active.

## Launch Shape

The cleanest launch path from current repo reality is:

- private beta and B2B pilot
- operator-admin provisioning
- workspace plans plus managed-credit balances
- manual beta grants for `beta_byok`
- invoice or contract-backed provisioning for managed pilot and enterprise workspaces
- no mobile self-serve payments
- no store-linked upgrade CTA inside the app

The runtime upgrade paths should therefore resolve as:

- `beta_byok` -> `not_available_in_app`
- `pilot_managed` and `team_managed` -> `operator_admin`
- `enterprise` -> `web_contact`

## Highest-Risk Blockers

The main monetization risks at baseline are:

- store-policy ambiguity if the app starts looking like a consumer paid cloud tool instead of a companion workspace
- BYOK becoming an infra-cost loophole if not tied to workspace budgets, token caps, and operator limits
- plan copy drifting ahead of real backend enforcement
- operator workflows remaining too manual if plan state and credit state stay outside the control plane
