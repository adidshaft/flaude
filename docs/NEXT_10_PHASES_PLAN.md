# Next 10 Phases Plan

## Current-State Audit

### Already Strong

- Shared mobile work context is real: workspace, project, thread, and terminal session state already persist together.
- Durable terminal sessions, replay, rename, archive, and idempotent command recovery are already in code, not just in docs.
- Provider, runtime, pricing, and release-posture truth are materially stronger than a prototype baseline.
- Deep-link and notification routing already preserve older `runs` payloads without forcing users onto broken paths.
- Home, Projects, Usage, and More already have calmer loading and retry treatment than earlier phases.

### Still Clumsy

- Top-level navigation still spends permanent space on `Projects` and `Usage` even though the requested daily workflow is `Home / Chat / CLI / More`.
- Home is useful, but it is still a light summary rather than the denser day-start operations snapshot this cycle calls for.
- Chat still mixes provider control, terminal watch, and thread switching in a way that feels backend-shaped.
- Terminal is durable, but the screen still reads partly like a terminal-management surface instead of an I/O-first CLI workbench.
- More is powerful, but it is still a lane list rather than a quick secondary action hub.

### Still Backend-Shaped

- Route ownership still reflects the previous IA reset: `terminal`, `projects`, and `usage` remain first-class route names even though only one of those should stay visibly primary.
- Chat thread switching is still list-centric rather than project-centric.
- Deploy/build visibility is present, but still scattered across project detail, jobs, and notifications.
- Home and Chat still rely on raw job/query collections more than explicit mobile workflow summaries.

### Visible IA Changes Needed

- Keep `/(tabs)/terminal` as the safe canonical route for now, but relabel the visible third tab to `CLI`.
- Hide `Projects` and `Usage` from the top-level tab bar and keep them as truthful secondary routes.
- Move project and deployment jumping into `Home`, `Chat`, and context-aware quick actions.
- Reshape `More` around `Usage`, `Account`, and `Control Center`.

### Highest Mobile Friction Today

- Too many primary destinations compete at the tab bar.
- Project/thread hopping from Chat still costs too many taps.
- Terminal sessions are durable but not surfaced as the obvious next action from conversations.
- Recent activity, failures, blocked work, and completed work are not summarized tightly enough on the first screen.
- More still makes users think in control-plane lanes instead of quick secondary actions.

## Sequenced Backlog

### Phase 30: IA Reset And Audit

- Record the route/state audit and map current routes into `Home / Chat / CLI / More`.
- Add route-map helpers and tests for visible tabs plus preserved hidden routes.
- Preserve deep-link compatibility for `terminal`, `runs`, `projects`, `usage`, `inbox`, and project detail.

### Phase 31: Home Dashboard

- Promote Home into the default day-start snapshot for active work, last-24h work, alerts, spend, active terminals, and recently touched projects.
- Add compact collapsible sections with calm empty/loading/error states.
- Keep Home summary-first rather than turning it into an operator console.

### Phase 32: Chat IA Redesign

- Add compact Chat quick actions for projects/threads, CLI, and deployments.
- Shift thread navigation to project-grouped, collapsible sections optimized for mobile scanning.
- Keep conversation-first layout while making context switches low-stress.

### Phase 33: Chat And Terminal Linking

- Turn terminal references and linked context into direct jumps to the relevant CLI session.
- Keep project, deployment, and linked-terminal chips secondary to the transcript.
- Preserve durable draft and context scope.

### Phase 34: CLI Workbench V2

- Reframe the visible third tab as `CLI`.
- Separate new-session creation, active sessions, and recent/archived sessions more clearly.
- Keep input and output visually primary.

### Phase 35: CLI Parallel Session Management

- Tighten the tab/session selector, status labeling, rename/archive flows, and history treatment.
- Keep the active tab obvious and reduce management friction on a phone-sized screen.

### Phase 36: Projects And Deployments In The New Ecosystem

- Treat Projects and Usage as secondary routes that remain deep-linkable.
- Pull project and deployment entry points into Home and Chat quick actions.
- Keep deploy/build truth scoped to actual backend capability.

### Phase 37: More Quick-Action Hub

- Replace the current lane-first framing with a quick-action pattern around `Usage`, `Account`, and `Control Center`.
- Keep role-aware visibility and truthful billing/control-plane language.

### Phase 38: Compact UI System

- Tighten spacing, secondary type scale, chips, list rows, and collapse patterns across all four top-level surfaces.
- Increase information density without crowding the reading surface.

### Phase 39: Mobile Resilience And Continuity

- Preserve Home, Chat, CLI, and section-collapse context through reconnect, app resume, and stale-query refresh.
- Keep explicit stale/loading/retry state language calm and honest.

### Phase 40: Truth And Usability Pass

- Re-audit the major journeys after the IA reset.
- Narrow or relabel any UX that still promises more than the backend supports.
- Update backlog, progress, testing, and edge-case docs with what remains open.
