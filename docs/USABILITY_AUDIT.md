# Flaude Usability Audit

## Phase 10 Reality Check

### Already Strong

- Flaude already has a real control-plane and execution-plane split instead of fake local magic.
- The app already exposes provider readiness, usage posture, notifications, admin controls, build/deploy actions, and reconnect-aware job history.
- The mobile shell already has a clear visual system, shared primitives, and honest loading/retry states on several surfaces.
- Deep-link and notification routing already exist and were designed with durable backend truth in mind.

### Recently Improved

- Chat now has a fuller compose posture for longer turns without dropping the visible lane context or exit affordance.
- Assistant replies now separate prose, lists, code, and detected file references more clearly instead of staying one dense transcript wall.
- Project detail and CLI now explain project-root / command-focus truth more explicitly so file context and terminal context feel anchored to the same durable project.
- Cross-surface jumps between Project, Chat, and CLI now preserve more of the selected project / active-work context when that truth already exists.

### Currently Clumsy

- Chat is still part conversation surface, part provider dashboard, part terminal watch screen.
- Runs is still job-centric instead of feeling like a real mobile command workbench.
- Projects were hidden behind `More`, which made core workspace activity feel secondary.
- Workspace switching existed, but the selected project/thread/job model was not explicit or reusable.
- Drafts were too coarse for real context switching because chat drafts were only stored per workspace.
- Long-form chat composition still needs a fuller mobile compose posture so larger turns do not fight the screen.
- Assistant replies still need a clearer structure for file references, work summaries, and next actions instead of a single dense transcript block.
- Project detail still needs a more explicit project-root / working-directory model so file context and terminal context feel anchored to the same place.

### Still Misleading Or Too Backend-Shaped

- `Runs` looked closer to a run receipt browser than a user-entered terminal workbench.
- `More` was carrying too many first-class product surfaces as modal lanes.
- Project context was not persistent enough across Chat, Runs, and Project detail.
- Old route names and route payloads (`runs`) leaked backend history into the user IA.
- Terminal copy could still imply more shell continuity than the current durable-job backend actually provides.
- Chat could still imply broader attachment or structured-file behavior than the backend truth currently supports if the composer and output layout are not kept honest.

### Fix First For User-Perceived Quality

1. Make context obvious everywhere: workspace, project, thread, terminal lane.
2. Promote Projects and Terminal to top-level surfaces.
3. Keep old deep links working while moving the canonical user path to the new IA.
4. Add reusable mobile selectors instead of repeating screen-local dropdown behavior.
5. Persist drafts and selections at the same scope users think in.

## Top 10 Usability Problems

1. `Projects` was hidden inside `More`, even though it is a primary work surface.
2. `Runs` mixed live work, history, composer, and selection state without a stable context model.
3. Chat thread switching was implicit and not fast enough for repeated project/thread hops.
4. Project switching from chat required too much mental bookkeeping.
5. The current workspace/project/thread/job was not consistently visible at the top of work screens.
6. Chat drafts were only workspace-scoped, so switching threads or projects risked draft confusion.
7. The old `Runs` route name was still the canonical deep-link target, even after the product direction moved toward `Terminal`.
8. More/settings had useful depth but carried too many day-to-day actions that should have been top-level.
9. Project detail could reopen stale scope after navigation because there was no shared selection model.
10. Deep-link recovery handled routing, but the app IA still exposed hidden or stale context after those links landed.
11. Long chat composition still needs a fuller screen posture on mobile so long prompts do not feel cramped.
12. Assistant responses need structured summaries that separate prose from file/work references without overclaiming backend support.

## Backend-Shaped Screens

These screens still expose backend structure more than mobile task flow:

- `Chat`: provider/model truth was good, but the overall screen still behaved like a mixed control-plane status board.
- `Runs`: durable job truth was solid, but the UX was receipt- and log-first rather than I/O-first.
- `More`: too many important surfaces were collected into modal drawers instead of dedicated work screens.
- `Project detail`: file and build/deploy truth existed, but there was no shared work-context framing around it.

## Canonical Context Model

Flaude should treat these as first-class, user-visible context objects:

- `workspace`
- `project`
- `chat thread`
- `terminal session/tab`
- `active job`

Current implementation status:

- `workspace`: implemented
- `project`: implemented and now shared across Home, Chat, Terminal, Projects, and Project detail
- `chat thread`: implemented and now shared through the work-context selector model
- `terminal session/tab`: implemented as a first durable session pass; still not a PTY and still constrained around command-style input
- `active job`: implemented

## Chosen Information Architecture

The target IA for phases 10-19 is now:

- `Home`
- `Chat`
- `Terminal`
- `Projects`
- `Usage`
- `More`

Hidden-but-supported legacy routes remain:

- `/(tabs)/runs`
- `/(tabs)/inbox`

Rationale:

- `Inbox` still matters, but it behaves better as a deep-link / notification destination than as a top-level persistent tab.
- `Projects` and `Terminal` are now first-class because they represent daily work, not edge administration.
- `More` should hold settings, providers, device, security, and archive depth rather than core creation flow.

## Route Map And Screen Ownership

### Top-Level User Routes

- `/(tabs)` -> `Home`
- `/(tabs)/chat` -> `Chat workbench`
- `/(tabs)/terminal` -> `Terminal workbench`
- `/(tabs)/projects` -> `Projects landing / workbench`
- `/(tabs)/usage` -> `Usage truth / settlement`
- `/(tabs)/more` -> `Settings, providers, device, security, archive`

### Hidden Compatibility Routes

- `/(tabs)/runs` -> legacy route kept for deep-link compatibility; canonicalized to `Terminal`
- `/(tabs)/inbox` -> notification/inbox destination kept available without occupying a permanent tab slot
- `/project/[id]` -> project detail / files / preview / build / deploy

### Screen Ownership Notes

- `Home`: summary and routing, not deep editing
- `Chat`: conversation, thread context, provider/model truth, linked terminal awareness
- `Terminal`: direct commands, live output watch, history, interruption posture
- `Projects`: project list, preview posture, recent activity, fast jump into files
- `Project detail`: focused file/edit/build/deploy lane for one project
- `Usage`: settled vs pending vs drift truth
- `More`: workspace switching, providers, device registration, security/admin, archive

### Compose And Continuity Notes

- Chat should be able to expand for longer compose sessions without losing the compact context row that tells the user where they are.
- Project detail should explain the active project root or working-directory anchor when a file or terminal action is being surfaced.
- Continuity between Chat, Project detail, and CLI should feel like one shared context model, not three unrelated restores.

## Selection Pattern

All context changes should use the same mobile vocabulary:

- compact context card at the top of each work surface
- tap-to-open bottom-sheet selector
- row-based options with status pills and recency/detail copy

Current selector primitives introduced in this phase:

- shared work-context summary card
- shared context selector modal
- workspace-scoped selection store
- canonical route normalization helpers

## Edge Cases To Watch Closely

- deleted project while selected
- deleted chat thread while selected
- suspended workspace while a work screen is open
- deep link or push route into missing context
- old app route payloads targeting `runs`
- project switch while a thread draft is open
- workspace switch while project/thread/job selections are cached locally

## Phase 10 Decision

The app should keep the existing backend truth and safety model, but the mobile shell should no longer make core workspace activity feel secondary. Phase 10 therefore resets IA and shared context first, before claiming richer terminal/session behavior in later phases.
