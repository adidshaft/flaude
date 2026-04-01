# Plan Catalog

This catalog is intentionally small enough to launch truthfully.

## Launch-Ready Plans

### `beta_byok`

Use for:

- invited private beta
- operator-provisioned BYOK-first workspaces

Includes:

- chat, CLI, build, and deploy within current product limits
- BYOK live provider access
- mock provider access
- per-thread model choice from the visible catalog
- per-thread `Planning` and `Fast`
- usage visibility
- operator-managed beta provisioning
- rollout stage: beta

Does not include:

- platform-managed live provider access
- in-app checkout
- self-serve upgrade

Default limits:

- daily budget: 1500 cents
- daily token limit: 300000
- managed credits: included beta posture, not a hard managed-credit cap

### `pilot_managed`

Use for:

- approved managed-usage pilots
- operator-reviewed workspaces that need managed provider access before broader team rollout

Includes everything in `beta_byok`, plus:

- platform-managed live provider access
- managed-credit enforcement
- moderate managed-credit balance
- rollout stage: operator-gated

Default limits:

- daily budget: 2500 cents
- daily token limit: 500000
- managed credits: 5000 cents

### `team_managed`

Use for:

- team pilots
- approved managed-usage workspaces

Includes everything in `pilot_managed`, plus:

- platform-managed live provider access
- higher daily workspace limits
- larger managed-credit balance
- rollout stage: operator-gated

Default limits:

- daily budget: 4000 cents
- daily token limit: 900000
- managed credits: 40000 cents

### `enterprise`

Use for:

- contract-backed operator-managed workspaces
- manual rollout with override support

Includes:

- BYOK live provider access
- platform-managed live provider access
- operator-admin overrides
- higher default credit pool
- higher daily limits
- rollout stage: operator-gated contact path

Default limits:

- daily budget: 12000 cents
- daily token limit: 2000000
- managed credits: 250000 cents

## Not Launch-Ready

The following are explicitly not launch-ready in this repo state:

- free self-serve consumer plan
- in-app consumer subscription
- in-app credit packs
- self-serve web checkout linked from the mobile app

## Plan Design Rules

1. Every plan boundary must be enforceable in backend logic.
2. Model choice remains intact inside the catalog the workspace is entitled to use.
3. `Planning` and `Fast` are not paywalled at launch.
4. BYOK is a plan entitlement, not a billing loophole.
5. Managed live usage is separately gated because it changes Flaude's cost liability.
