# Phase 10-19 Progress

## Current Snapshot

- Phase 10: foundation implemented
- Phase 11: partial foundation implemented
- Phase 12: first durable terminal workbench pass implemented
- Phase 13: first durable terminal session protocol pass implemented
- Phase 14: first project workbench pass implemented
- Phases 15-19: planned, not yet implemented in this pass

## Phase 10

### What Changed

- Added a canonical mobile work-context model for workspace/project/thread/terminal selection.
- Added reusable context summary cards and selector modals.
- Promoted `Terminal` and `Projects` to top-level tabs.
- Kept legacy `runs` links compatible while normalizing canonical routing toward `Terminal`.
- Added project/thread selection and route-normalization tests.

### Why It Improves Usability

- Major work surfaces now expose current context before the user acts.
- Project switching no longer requires backing out through `More`.
- Old deep links still work, but the IA now matches the product direction.

### Edge Cases Found

- old `runs` deep links would drift away from the new IA unless canonicalized
- workspace-scoped selections need validation every time overview data refreshes
- thread selection can silently become stale when project context changes

### Deferred

- true workspace picker on every work surface
- terminal session/tab objects
- project search and recent files on the top-level Projects screen

### Tests Added

- `apps/mobile/src/lib/work-context.test.ts`
- chat draft scope extensions in `apps/mobile/src/lib/drafts.test.ts`
- updated notification and inbox route tests

### Still Feels Weak

- `More` is now grouped more coherently, but activity still exists as both a calm lane and a hidden legacy `Inbox` route for compatibility
- `Inbox` is still a hidden route rather than a redesigned calm notification center

## Phase 11

### What Changed

- Chat now has explicit workspace/project/thread/model context at the top.
- Added in-place project and thread selectors.
- Chat drafts now persist by workspace + project + thread scope.

### Deferred

- pinned threads
- unread thread signals
- auth-expiry/message-send recovery polish beyond existing session handling

## Phase 12

### What Changed

- `Terminal` is now the canonical top-level route.
- Terminal now shares workspace/project context with the rest of the work surfaces.
- The terminal screen now uses durable terminal sessions instead of a single watched-job lane.
- Users can create, rename, switch, locally close, and archive terminal tabs from mobile.
- Command drafts now persist by workspace + project + terminal session scope.
- Terminal replay now comes from session detail, session events, and session-linked job history instead of only the currently selected job.

### Why It Improves Usability

- Terminal now feels like a resumable workbench rather than a run receipt browser.
- Parallel tab switching is possible without leaving the screen or losing command context.
- Background recovery is calmer because the session itself is durable, not just the last job.

### Edge Cases Found

- a completed terminal command clears `currentJobId`, so clients must treat job history and replay as the durable completion source
- duplicate reconnect submits must hit idempotency before the busy-tab guard, or the user gets a misleading `busy` error instead of their original command state
- archived sessions need an explicit non-editable posture instead of pretending they are still live tabs

### Deferred

- richer command history suggestions beyond recent replay
- explicit stdin-request UX for commands that expect interactive input
- long-output virtualization and heavier scrollback optimization

### Tests Added

- `apps/api/src/server.test.ts`
- `apps/mobile/src/lib/api.test.ts`
- `apps/mobile/src/lib/drafts.test.ts`
- `apps/mobile/src/lib/notifications.test.ts`
- `apps/mobile/src/lib/work-context.test.ts`

### Still Feels Weak

- terminal output is durable and reconnect-safe, but still not a true PTY stream
- tab management is functional, but still needs better history/pinning ergonomics

## Phase 13

### What Changed

- Added first-class `terminal_sessions` persistence in the DB layer.
- Added session lifecycle APIs for create/list/get/update/archive.
- Added session command submission and replay APIs.
- Added terminal-specific event types for session created/updated, command accepted, output, finished, and cancel requested.
- Session-linked job notifications can now deep-link directly back into Terminal with a `terminalSessionId`.
- Terminal command submission now applies route-level idempotency before the busy-session guard so reconnect retries recover the original command response.

### Why It Improves Usability

- Terminal tabs are now real server-side records instead of local UI inventions.
- Reconnect recovery can rebuild a tab from durable state even if the app was backgrounded or relaunched.
- Duplicate command retries are less stressful because the API can return the original in-flight command instead of silently creating or denying confusing duplicates.

### Edge Cases Found

- replay-safe terminal UX depends on treating `terminalSession.status`, session events, and linked job history together rather than overloading `currentJob`
- idempotency must live at the terminal-command route boundary, not only at job creation time
- session archive semantics need to stay honest so archived tabs cannot accept new commands

### Deferred

- dedicated terminal cancel endpoint separate from job cancel
- richer replay cursors and pagination controls for very long scrollback
- capability-matrix copy and deeper terminal limitations work that belongs in Phase 17

### Tests Added

- `packages/db/src/index.test.ts`
- `apps/api/src/server.test.ts`

### Still Feels Weak

- terminal session protocol is durable, but the backend capability surface is still intentionally narrower than a real unrestricted shell
- more realtime and replay polish is still needed for very large outputs or many open tabs

## Phase 14

### What Changed

- Added project search/filtering on the top-level `Projects` tab.
- Wired project detail into the existing draft store so selected file, local per-file drafts, and recent file paths restore by workspace + project scope.
- Added quick-access file rows for recent and unsaved files.
- Added file search in project detail without forcing the editor to eagerly load every file body.
- Added editor metadata and safer local-draft handling so background refreshes do not clobber unsaved file edits.

### Why It Improves Usability

- Projects now feels closer to a lightweight mobile IDE workbench instead of a single long file list.
- Users can jump back to the file they were editing after interruption without manually hunting through the project tree again.
- Unsaved draft state is more trustworthy because server refreshes no longer overwrite local edits.

### Edge Cases Found

- stale server refresh could overwrite an unsaved local file edit if the editor treated every refetch as the new source of truth
- persisted recent/selected file paths can point at deleted files after project changes and need pruning
- search should never imply file bodies are preloaded; it must stay path-based unless a file is actually opened

### Deferred

- conflict-resolution UI when the same file changed elsewhere and the user wants a diff-aware merge
- richer recent/open file tabs instead of a quick-access list
- project detail pagination/virtualization for very large file sets

### Tests Added

- `apps/mobile/src/lib/drafts.test.ts`
- `apps/mobile/src/lib/project-detail.test.ts`
- `apps/mobile/src/lib/project.test.ts`

### Still Feels Weak

- project editing is much safer, but still uses a plain text editor rather than a more structured mobile code-editing experience
- quick-access rows are helpful, but true multi-file editor tabs are still deferred

## Remaining Phases

- Phase 15: not started
- Phase 16: not started
- Phase 17: not started
- Phase 18: not started
- Phase 19: not started
