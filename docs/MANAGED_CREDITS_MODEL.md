# Managed Credits Model

## Launch Shape

Managed credits are the launch billing unit for platform-managed Flaude provider usage.

They are:

- granted per workspace
- consumed by platform-managed billable work
- visible in mobile and admin surfaces
- enforced server-side before work is queued
- limited to platform-managed live provider traffic at launch

## Credit Source

At launch, managed credits come from:

- starter grants attached to workspace plan provisioning
- operator-admin manual top-ups
- operator-admin negative adjustments if needed

At launch, credits do not come from:

- in-app purchases
- app-linked self-serve checkout
- automatic monthly renewals inside the app

## Consumption Model

The repo already has a versioned usage ledger.

Launch credit math should therefore be:

- the managed-credit balance on the workspace forms the positive side
- managed-usage forecast from the usage ledger forms the negative side
- pending estimated usage counts immediately
- settled usage replaces estimates when reconciliation finishes
- reversed usage drops back out of forecast

## Hard Stops

The control plane blocks new managed-provider work when:

- available managed credits are below the request estimate for a platform-managed live request
- billing status is `past_due` or `restricted`
- workspace status is `suspended`

## Soft Warnings

The UI should warn when available credits fall below:

- 50%
- 20%
- 0%

## Plan Interaction

- `beta_byok` does not use a hard managed-credit cap because the launch default is BYOK-first
- `pilot_managed`, `team_managed`, and `enterprise` can use managed providers and managed credits
- BYOK live traffic still stays under workspace budgets and token limits, but it is not debited from the managed-credit pool at launch

## Commercial Collection Path

At launch, managed credits are funded through:

- operator-provisioned pilot grants
- manual invoice-backed credit grants
- contract-backed enterprise provisioning

At launch, they are not funded through:

- mobile in-app purchase
- self-serve mobile upgrade
- open consumer checkout inside the app
