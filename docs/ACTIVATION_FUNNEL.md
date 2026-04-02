# Activation Funnel

## Goal

Make the first invited session short, calm, and truthful.

The user should understand three things quickly:

- what Flaude is
- what their workspace can do right now
- what to do next to get first value

## Funnel Stages

### 1. Invite accepted

Expected outcome:

- the user knows they are in an invited beta
- the app does not imply open public launch

Copy truth:

- access is workspace-gated
- billing remains outside the app
- capability depends on workspace posture

### 2. Sign in

Expected outcome:

- the user completes auth without reading a long explanation first
- auth failures feel like recovery prompts, not dead ends

Success signal:

- the user reaches a workspace-aware shell

### 3. Workspace selected

Expected outcome:

- the user can see which workspace they are in
- the user can tell whether the workspace is active, restricted, or suspended

Success signal:

- current workspace state is obvious before the user starts work

### 4. Posture explained

Expected outcome:

- the user understands BYOK-first versus managed-live posture
- the user understands what the workspace can and cannot do

Success signal:

- the user can explain the current posture back in one sentence

### 5. First value

Expected outcomes:

- start a first chat thread
- open a first project
- start a first CLI session
- review usage posture without confusion

Success signal:

- the user reaches a meaningful action within minutes, not after hunting through menus

### 6. Recovery and support

Expected outcome:

- if something is blocked, the user knows why
- if something looks wrong, the user knows how to report it

Success signal:

- support and feedback are reachable from the main shell without implying consumer support tooling

## Activation Rules

- Keep onboarding dismissible.
- Keep onboarding compact.
- Do not replace the product with a tutorial.
- Show posture only when it helps the next action.
- Prefer honest empty states over generic marketing copy.

## Minimal Instrumentation

Track only the checkpoints that help the team understand invited-beta activation:

- `auth.signed_in`
- `workspace.activation_viewed`
- `workspace.blocked_viewed`
- `provider_setup_viewed`
- `provider_key_saved`
- `chat.first_started`
- `cli.first_started`
- `project.first_opened`
- `support.report_opened`

Current truthful note:

- the mobile app does not yet expose a broad first-project creation flow, so the current checkpoint tracks first project open instead of pretending mobile project creation is the primary activation path
- support reporting now carries route context so operators can distinguish activation stalls from downstream product bugs without adding a heavier analytics stack
