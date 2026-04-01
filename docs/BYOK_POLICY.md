# BYOK Policy

## Launch Truth

BYOK means a workspace stores its own provider credential for live model access.

At launch, BYOK does not mean:

- free usage on Flaude infrastructure
- unlimited CLI, build, or deploy activity
- exemption from daily budgets
- exemption from policy enforcement

## What BYOK Changes

BYOK changes:

- who supplies the provider credential
- which live providers can be used when platform-managed access is not enabled
- operator liability for provider credential ownership

BYOK does not change:

- Flaude infrastructure cost
- execution cost
- artifact/storage cost
- operator observability cost
- quota enforcement

## Launch Enforcement

For launch:

- `beta_byok` workspaces can use live providers only through workspace BYOK
- `pilot_managed`, `team_managed`, and `enterprise` workspaces can use either BYOK or platform-managed live providers
- if budgets or token limits are exhausted, BYOK live requests still stop
- managed credits are not debited for BYOK live requests at launch

## Why BYOK Still Has Limits

Even under BYOK, Flaude still pays for:

- control-plane execution
- orchestration
- logging and auditability
- artifact handling
- mobile sync and operator surfaces

The launch product therefore keeps BYOK under workspace budgets and token limits instead of pretending BYOK makes the platform free to operate. Managed credits stay reserved for platform-managed live provider traffic.

## User-Facing Wording Rule

The app should describe BYOK as:

- "your provider key powers the live model path"

The app should not describe BYOK as:

- "unlimited"
- "free"
- "outside workspace limits"
