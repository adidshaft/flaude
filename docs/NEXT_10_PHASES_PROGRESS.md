# Next 10 Phases Progress

## Snapshot

- Phase 30: audit completed, IA migration in progress
- Phase 31: first implementation pass completed
- Phase 32: first implementation pass completed
- Phase 33: first implementation pass completed
- Phase 34: first implementation pass completed
- Phase 35: first implementation pass completed
- Phase 37: first implementation pass completed
- Phases 36, 38, 39, and 40: still open for deeper polish

## Phase 30

### What Changed

- Audited the current mobile shell, shared work-context state, tab routes, deep-link helpers, and current docs before changing architecture.
- Confirmed the repo already closed major foundation work around shared context, durable terminal sessions, provider/runtime truth, pricing truth, and release posture.
- Chose the safer IA migration path:
  - visible shell becomes `Home / Chat / CLI / More`
  - `terminal`, `projects`, `usage`, `inbox`, and legacy `runs` stay supported internally for route compatibility

### Why It Improves Usability

- The product can move to the requested mobile IA without discarding already-closed route and state work.
- Users get a simpler first-read tab model while existing notifications, saved links, and persisted context remain stable.

### Edge Cases Found

- Hidden routes still matter because notifications and older saved links can legitimately target them.
- The current repo has no persisted collapse-state model yet, which blocks project-centric Chat navigation polish.
- More currently groups control surfaces well, but not in the requested quick-action vocabulary.

### Deferred

- Full deploy/project relocation into secondary entry points is still tied to screen implementation work.
- Manual QA for the new four-tab shell remains pending until code lands.

### Tests Added

- `apps/mobile/src/lib/navigation.test.ts`

## Phase 31

### What Changed

- Rebuilt `Home` around a denser snapshot model instead of a light summary card.
- Added helper-driven classification for:
  - active chats
  - active CLI sessions
  - recent builds/deploys
  - blocked work
  - failed work
  - queued work
  - completed work in the last 24 hours
  - recently updated projects
- Added persistent collapsible Home sections through the shared mobile work-context store.

### Why It Improves Usability

- A returning user can now understand current work, recent work, and spend posture from the first screen without opening multiple tabs.
- Home feels closer to an operations snapshot for one person’s workspace rather than an admin dashboard.

### Edge Cases Found

- Home density depends on staying calm under empty states, not just under busy workspaces.
- Hidden secondary routes still need clear entry points from Home now that they are no longer top-level tabs.

### Deferred

- Richer “approvals waiting” treatment once approval-specific data becomes more explicit in overview payloads.
- Additional real-device layout tuning after manual QA.

### Tests Added

- `apps/mobile/src/lib/home-dashboard.test.ts`

## Phase 32

### What Changed

- Chat now exposes compact quick jumps for `Projects / Threads`, `CLI`, and `Deployments`.
- Added project-grouped thread sections with persistent collapse state.
- Kept the transcript and composer conversation-first while making thread switching project-centric.

### Why It Improves Usability

- Project and thread changes now feel closer to returning to a workspace lane than to reopening a generic list.
- Chat no longer requires leaving the conversation surface for the most common context switches.

### Edge Cases Found

- Collapse state must remain workspace-scoped or one project’s preferences leak into another workspace.
- Workspace-wide threads still need a dedicated group so they do not disappear when no project is selected.

### Deferred

- Richer unread or pinned-thread signals.
- Inline transcript references to terminal sessions beyond the linked-context cards.

### Tests Added

- `apps/mobile/src/lib/chat-workspace.test.ts`

## Phase 33

### What Changed

- Added linked-context chips for current project, linked CLI session, and the most relevant deployment/build job.
- Added direct jumps from Chat into the linked CLI session when terminal work exists for the current thread.

### Why It Improves Usability

- Chat now acts more like the control surface for the surrounding work without collapsing Chat and CLI into one screen.
- The user can move from conversation to command work with less stress and fewer taps.

### Edge Cases Found

- Linked terminal affordances must stay secondary so Chat does not overread as a terminal screen.
- Deployment linking depends on truthful project/job scope, not on generic “deployments exist” copy.

### Deferred

- More structured chat-message references when the backend exposes richer assistant metadata.

## Phase 34

### What Changed

- The visible third top-level tab is now `CLI`, while the safe underlying route remains `terminal`.
- CLI copy now emphasizes direct input/output, durable sessions, and non-PTY truth.
- Added a clearer `Start or resume` section before deeper session management.

### Why It Improves Usability

- The visible IA now matches the requested four-tab model without breaking persisted routes and deep links.
- Users see the command workbench as a place to type first, not just a place to inspect receipts.

### Edge Cases Found

- The visible label and underlying route name differ intentionally, so docs and helpers must keep that explicit.

### Deferred

- More aggressive output virtualization for very long sessions.

## Phase 35

### What Changed

- Added helper-driven active/idle/archived CLI session grouping.
- Surfaced recent and archived sessions more explicitly under the main tab row.
- Preserved current active tab/session clarity while keeping rename/archive flows intact.

### Why It Improves Usability

- Parallel terminal sessions now read more clearly on a phone-sized screen.
- Users can distinguish “current”, “ready to resume”, and “archived for replay” faster.

### Edge Cases Found

- Recent session rows must not imply archived sessions are still writable.
- Session grouping has to stay aligned with durable backend status, not just local UI state.

### Tests Added

- `apps/mobile/src/lib/cli-workbench.test.ts`

## Phase 37

### What Changed

- Reframed `More` around quick secondary actions for `Usage`, `Account`, and `Control Center`.
- Kept existing deeper modal lanes available as secondary tools instead of primary navigation.
- Added role-aware quick-action helper coverage for Control Center visibility.

### Why It Improves Usability

- More now behaves more like a lightweight secondary hub and less like a hidden second navigation system.
- Usage and account access remain close at hand without implying they deserve permanent top-level tabs.

### Edge Cases Found

- Control Center must stay role-aware or the UI will over-promise operator access.
- Usage quick actions must stay honest about billing being outside the app.

### Deferred

- Stronger visual anchoring for the quick-action interaction after manual device review.

### Tests Added

- `apps/mobile/src/lib/more-quick-actions.test.ts`
