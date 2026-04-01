# Pricing And Ledger Model

This document defines the closure target for pricing, budget enforcement, and usage truth.

## Current Closure State

The repo now uses one versioned pricing registry centered in `packages/runtime/src/index.ts`.

Current source-of-truth pieces:

- `PRICING_VERSION = 2026-04-01`
- chat pricing helpers in `estimateChatRequestUsage()` and `priceChatTokens()`
- terminal pricing helpers in `estimateTerminalCommandUsage()` and `settleTerminalCommandUsage()`
- build/deploy pricing helpers in `estimateBuildUsage()` and `estimateDeployUsage()`
- shared usage-entry metadata fields:
  - `pricingVersion`
  - `meterKind`
  - `billingBasis`
  - `settlementSource`

`apps/api/src/server.ts`, `packages/orchestrator/src/index.ts`, `packages/db/src/index.ts`, and `apps/mobile/src/lib/usage.ts` now all consume the same estimate-vs-settlement story.

## Closure Target

One versioned pricing registry must drive:

- chat preflight estimate
- chat settlement metadata
- terminal command estimate
- terminal command settlement
- build estimate
- build settlement
- deploy estimate
- deploy settlement
- usage dashboard and budget threshold math

## Pricing Registry Shape

Each pricing rule should carry:

- `pricingVersion`
- `meterKind`
- `category`
- `providerId` when applicable
- `modelId` when applicable
- `billingBasis`
- `rate`
- `unit`
- `source`

## Meter Kinds

The current closure target is:

- `chat_tokens`
- `terminal_wall_time`
- `build_static_preview`
- `deploy_artifact`

If broader execution or deploy support is added later, new meters should be appended rather than mutating the meaning of the current ones.

## Billing Bases

The system must distinguish:

- `provider_settled`
- `execution_measured`
- `internal_fixed`
- `estimate_only`
- `reversal`
- `drift_adjustment`

Current contracts already expose `estimated`, `settled`, and `reversed` status. The closure pass preserved that high-level status while adding settlement metadata and a pricing version per usage entry.

## Budget Rule

Budget enforcement must use the same pricing source as the usage dashboard.

That means:

- preflight estimate uses the registry
- the ledger stores the estimate source and pricing version
- settlement updates the same entry lineage rather than inventing a second pricing model
- threshold views explain pending estimate versus settled usage without switching formulas

## Truth Labels

Allowed labels:

- `estimated`
- `pending settlement`
- `settled`
- `reversed`
- `drift adjusted`

Not allowed:

- claims that a pending estimate is already a final bill
- claims that build/deploy cost is provider-billed when it is internally fixed
- different budget stories between chat, usage, and admin surfaces

## Verification Notes

- reversed entries are excluded from daily estimate totals in `packages/db/src/index.ts`
- budget enforcement and dashboard thresholds both use forecast math based on `max(estimated, settled)`
- targeted tests cover pricing versioning, reversal handling, and shared estimate/settlement metadata
