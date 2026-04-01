# Mobile Workflow Model

## Primary Surfaces

The visible top-level mobile shell for this cycle is:

1. `Home`
2. `Chat`
3. `CLI`
4. `More`

This is a visible IA decision, not a denial of the current route graph. The repo still preserves hidden or secondary routes where that is safer for deep links and durable state.

## Supported Secondary Routes

- `/(tabs)/projects`
- `/(tabs)/usage`
- `/(tabs)/inbox`
- `/(tabs)/terminal`
- `/(tabs)/runs` as a compatibility alias
- `/project/[id]`

## Workflow Ownership

### Home

- answer: what matters right now?
- show: active work, last 24 hours, failures, spend posture, recent projects, and blocked actions
- act as: the default landing surface

### Chat

- answer: what conversation and project am I in?
- show: current workspace, project, thread, model, linked terminal, and deployment context
- act as: the main intent surface

### CLI

- answer: which terminal session is active and what can I safely type?
- show: new-session entry, active sessions, recent sessions, input, output, and command status
- act as: the command workbench, not a log viewer and not a full PTY shell

### More

- answer: what secondary controls do I need right now?
- show: `Usage`, `Account`, and `Control Center` as quick actions
- act as: a light secondary hub, not a fifth admin dashboard

## Persistent Context Objects

The mobile app should always make these objects legible:

- workspace
- project
- chat thread
- terminal session/tab
- active deployment/build when relevant

## Truth Boundaries

- CLI remains a constrained command surface, not a full unrestricted shell.
- Deployment language stays scoped to actual project capability.
- Control Center actions remain role-aware and must not appear as general-user controls when authorization is absent.
- Mobile billing remains outside the app.

## Navigation Rules

- One-handed switching should prefer compact buttons, chips, and sheets over tall navigational detours.
- Top-level tabs should minimize context loss.
- Secondary destinations should stay reachable from the surface where the user notices the need for them.
- Old route payloads must continue to resolve safely into the visible IA.
