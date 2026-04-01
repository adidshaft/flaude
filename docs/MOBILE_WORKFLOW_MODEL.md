# Mobile Workflow Model

## Primary Surfaces

The visible top-level mobile shell for this cycle remains:

1. `Home`
2. `Chat`
3. `CLI`
4. `More`

This shell is already live and should now be refined rather than replaced.

## Supported Secondary Routes

- `/(tabs)/projects`
- `/(tabs)/usage`
- `/(tabs)/inbox`
- `/(tabs)/terminal`
- `/(tabs)/runs` as a compatibility alias
- `/project/[id]`

## Workflow Ownership

### Home

- answer: what matters right now, what changed recently, and what should I do next?
- show: ongoing work, work completed in the last 24 hours, active/recent threads, active CLI sessions, deployments/builds, recently updated projects, usage posture, and blocked or failed work
- act as: the default landing surface for return-to-work

### Chat

- answer: which project and thread am I in, and what related work can I jump to quickly?
- show: conversation first, with compact project/thread access plus linked CLI and deployment context
- keep a compact composer-adjacent control row for:
  - thread-local conversation mode
  - thread-local provider/model
  - add-context actions
- restore the thread's own provider/model and conversation mode when the user switches lanes
- act as: the main intent and coordination surface

### CLI

- answer: which session is active, what can I safely type, and what work is resumable?
- show: session strip or switcher, create/resume actions, visible command composer, live output, and truthful status labels
- act as: a constrained command workbench, not a log page and not a full PTY shell

### More

- answer: which secondary control do I need right now?
- show: `Usage`, `Account`, and `Control Center` with clear role-aware boundaries
- act as: a lightweight secondary hub

## Persistent Context Objects

The mobile app should keep these obvious at all times:

- workspace
- project
- project root / working directory
- chat thread
- chat thread provider/model
- chat thread conversation mode
- terminal tab/session
- active deployment/build when relevant

## Navigation Rules

- one-handed switching should prefer compact strips, chips, sheets, and short action rows over tall detours
- sidebars can support dense workspaces, but the main surface should still expose the most common next actions
- collapse patterns should reduce noise, not hide the likely next step
- secondary routes should remain reachable from the surface where the user notices the need for them
- compatibility routes must continue to resolve safely inside the new shell

## Truth Boundaries

- Flaude is a mobile-first AI workspace, not a remote desktop.
- CLI remains a constrained command surface with narrowed line-input support, not a full unrestricted shell.
- Deployment/build language must stay scoped to actual project capability and backend support.
- Chat `Planning` and `Fast` are currently runtime-bias controls, not provider-native reasoning toggles.
- Add-context affordances can insert explicit text context today, but unsupported attachment types must stay clearly gated.
- Control Center remains operator-only where authorization is absent.
- Billing and subscription changes remain out of app.

## Mobile Compose And Continuity

- Chat may temporarily expand into a fuller compose posture on small screens when the user is writing a longer turn, but the exit path and current context must stay obvious.
- Assistant replies should be structured where the product has enough truth to do so, with file references, work summaries, and next actions separated from the main prose when possible.
- Project detail should speak in terms of an active project root or working directory when that helps the user understand where files and terminal actions are anchored.
- Transitions between Chat, Project detail, and CLI should preserve the same selected workspace, project, thread, and terminal context rather than re-deriving a new one silently.
