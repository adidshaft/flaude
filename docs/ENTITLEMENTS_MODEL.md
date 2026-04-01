# Entitlements Model

## Scope

Entitlements resolve at three layers:

- user role
- workspace plan
- runtime path

## User-Level Entitlements

Derived from membership role:

- `member`
  - can use workspace features allowed by the workspace plan
  - cannot change billing state
  - cannot change provider keys unless separately elevated later
- `owner`
  - can use workspace features
  - can manage workspace billing state
  - can manage provider keys
- `operator`
  - can do everything an owner can for launch
  - can override plan, status, and credits

## Workspace-Level Entitlements

Resolved from `planId` and `billingStatus`:

- `chatAllowed`
- `terminalAllowed`
- `buildAllowed`
- `deployAllowed`
- `byokAllowed`
- `managedUsageAllowed`
- `adminBillingControlsAllowed`

## Runtime-Level Entitlements

Resolved from the selected request path:

- mock path
  - always allowed when the workspace is active
- BYOK live path
  - requires `byokAllowed`
  - requires a workspace provider key
  - still requires credits, budgets, and token limits
- platform-managed live path
  - requires `managedUsageAllowed`
  - requires platform-managed credentials and rollout readiness
  - still requires credits, budgets, and token limits

## Billing Status Effects

`active`

- billable actions allowed if plan and credit checks pass

`beta`

- billable actions allowed for the BYOK-first beta lane
- operator-managed beta posture stays visible in copy and admin surfaces

`past_due`

- new managed work should be blocked
- operator review is required before managed usage resumes

`restricted`

- read access can remain
- new billable actions should be blocked

## Workspace Operational Status

`active`

- the workspace can run work if billing and entitlement checks pass

`suspended`

- the workspace is operationally blocked even if billing would otherwise allow work

## Enforced Launch Boundaries

At launch, Flaude should enforce:

- `beta_byok` cannot use platform-managed live provider paths
- platform-managed live work requires sufficient managed credits
- BYOK live work requires workspace BYOK plus workspace budget and token headroom
- all work still respects daily budget and token limits
- plan and credit changes require owner or operator authority
