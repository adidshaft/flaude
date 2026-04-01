# Billing Model

## Launch Billing Anchor

Flaude bills at the workspace level for launch.

Why:

- budgets already exist at workspace scope
- provider keys already exist at workspace scope
- usage and risk review already center on workspace scope
- operator/admin controls already act at workspace scope

## Billing State

Each workspace should carry:

- `planId`
- `billingStatus`
- `managedCreditBalanceCents`
- `lowCreditWarningCents`

The launch billing statuses are:

- `beta`
- `active`
- `past_due`
- `restricted`

## Managed Credit Model

Flaude uses one workspace managed-credit pool for launch.

That pool is derived from:

- operator-provisioned managed-credit balances
- manual credit adjustments
- managed-usage forecast derived from the usage ledger

The credit balance is therefore:

- current managed-credit balance
- minus managed-usage forecast still in flight

This keeps billing aligned with the same estimate-versus-settlement model the product already uses for budgets and usage UI.

## What Managed Credits Do Not Cover

At launch, the managed-credit meter does not try to separately resell or meter:

- execution minutes
- artifact storage
- deploy actions
- observability overhead

Those costs are bounded through workspace budgets, token limits, plan gates, and operator provisioning. This is simpler to enforce and explain during beta than pretending every backend cost is already a separate self-serve SKU.

## Enforcement Order

Before a billable action is accepted:

1. workspace status must be active
2. billing status must allow work
3. plan entitlements must allow the requested path
4. managed credits must cover the estimated cost when the request uses platform-managed live provider traffic
5. daily budget and token caps must still pass for both BYOK and managed paths

## Upgrade And Downgrade Truth

For launch:

- plan changes are operator-admin actions
- credit grants are operator-admin actions
- downgrade does not rewrite historical usage
- downgrade changes future entitlement checks
- workspace credits remain durable until consumed or explicitly adjusted
- `beta_byok` does not expose an in-app upgrade path
- `pilot_managed` and `team_managed` upgrade through operator-admin provisioning
- `enterprise` stays contact-led or contract-backed
- operator control edits must reject low-credit warnings above the managed-credit balance on managed-credit plans
- mobile billing surfaces should always pair consequence with the next allowed action instead of a vague upgrade promise

## Auditability

Billing must stay reconstructable through:

- workspace billing state
- credit grant and adjustment entries
- usage ledger entries
- admin audit events
- workspace risk and audit timelines
- `workspace.billing_updated` events that capture the changed billing-control fields
