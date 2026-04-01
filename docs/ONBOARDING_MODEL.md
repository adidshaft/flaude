# Onboarding Model

## Goal

Give an invited user enough context to reach first value quickly without turning Flaude into a tutorial app.

## Product Truth

- Flaude is a mobile-first AI workspace.
- The current launch posture is invited beta, not public launch.
- Workspaces are the activation anchor.
- BYOK is the default live path for most launch workspaces.
- Managed live usage is operator-gated by workspace plan and rollout posture.
- Billing and entitlement changes stay outside the app.

## First-Run Sequence

### 1. Sign in

The sign-in screen should explain:

- invited beta posture
- workspace-first model
- BYOK-first expectation
- the fastest first-value path

### 2. Confirm workspace

Immediately after auth, the user should be able to tell:

- which workspace is active
- whether it is active, restricted, or suspended
- whether it is BYOK-first or managed-eligible

### 3. Reach first value

The product should route users toward one of:

- first chat turn
- first CLI session
- first project open
- provider setup in More when live BYOK is required

## Tone Rules

- calm
- compact
- dismissible
- truthful

Avoid:

- long tutorials
- generic marketing copy
- remote-desktop or unrestricted-shell framing

## Minimum Onboarding Cues

- compact sign-in posture summary
- current-workspace activation summary on Home
- empty states that point to the next useful action
- BYOK setup explanation near provider controls
- visible support path in More

## Success Criteria

- invited users understand what Flaude is and what it is not
- invited users can tell what is blocked versus what is available
- invited users can reach first value within minutes
- the product feels like a trustworthy invited beta instead of an internal control plane
