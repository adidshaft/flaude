# Next Many Phases Progress

## Snapshot

- Phase A: first implementation pass completed
- Phase B: first implementation pass completed
- Phase C: first implementation pass completed
- Phase D: first implementation pass completed with truthful prompt/runtime-bias wording
- Phase E: first implementation pass completed
- Phase F: first implementation pass completed with honest gating for unsupported media upload
- Phase G: planned, docs-scaffolded
- Phase H: planned, docs-scaffolded
- Phases 48-64: still open for compact-system polish, resilience, heavy-workspace behavior, and RC-quality truth review

## Phase A

### What Changed

- Replaced the bulky Chat model section with a compact composer-adjacent control row.
- Added compact chips for:
  - conversation mode
  - model/provider
  - add context

### Why It Improves Usability

- Chat stays conversation-first while keeping the important controls visible and one tap away.

### Edge Cases Found

- Long model labels still need more device-level QA under narrow widths.

### Deferred

- Additional chip compression if mid-range Android devices feel too crowded in real use.

### Tests Added

- `apps/mobile/src/lib/chat-controls.test.ts`

## Phase G

### What It Is Tracking

- a more immersive compose posture for longer chat turns on mobile
- structured assistant output blocks with safer file/work summaries
- no claim of new backend attachment behavior

### Why It Matters

- the composer should feel easier to use on a phone without making Chat lose its conversation-first shape

### Edge Cases To Watch

- expanded compose must keep the current context visible enough to exit safely
- structured summaries should not imply file ownership or project scope that is not actually selected

## Phase H

### What It Is Tracking

- clearer project-root and working-directory truth in project-linked workflows
- tighter restore behavior across chat, project, and CLI hops
- route compatibility without confusing the canonical path

### Why It Matters

- the workspace/project/thread/session model only feels durable if the user can see the same context after moving between surfaces

### Edge Cases To Watch

- cross-surface restore should not silently swap the selected project or terminal tab
- root labels should stay aligned with the active project instead of generic folder language

## Phase B

### What Changed

- Added durable thread-local provider/model updates through the API and DB.
- Existing threads now restore their own provider/model instead of relying on workspace-local draft state.

### Why It Improves Usability

- Switching threads now restores the correct model automatically, which matches user expectation for durable chat lanes.

### Edge Cases Found

- A thread can become non-callable later if rollout or credentials change; UI still needs to show that posture calmly.

### Deferred

- Further model-search and overflow tuning for larger catalogs.

### Tests Added

- `packages/db/src/index.test.ts`
- `apps/mobile/src/lib/api.test.ts`

## Phase C

### What Changed

- Added durable per-thread `Planning` and `Fast` conversation modes.
- Chat draft restore now carries mode as well as local text and unsent model choice.

### Why It Improves Usability

- Frequent users can keep different threads optimized for planning-heavy or direct-execution work without resetting the control each time.

### Edge Cases Found

- Old drafts needed a safe default back to `Planning`.

### Deferred

- Any broader per-user defaults; thread-local truth stays primary.

### Tests Added

- `apps/mobile/src/lib/drafts.test.ts`

## Phase D

### What Changed

- Thread conversation mode now reaches the runtime path.
- Current truthful implementation:
  - `Planning` keeps a larger recent-conversation window and fuller response budget
  - `Fast` narrows the recent-conversation window and response budget for lower-latency bias

### Why It Improves Usability

- The mode control is no longer cosmetic. It changes how Flaude prepares and budgets the request.

### Edge Cases Found

- This is still not provider-native reasoning control, so the UI must keep saying that explicitly.

### Deferred

- Provider-specific request-level reasoning knobs, if and when the backend exposes them truthfully.

### Tests Added

- `packages/runtime/src/index.test.ts`

## Phase E

### What Changed

- Added compact model metadata near the composer:
  - cost posture
  - speed/depth hint
  - readiness state
  - request-path truth
- Kept full billing posture in `More / Usage`.

### Why It Improves Usability

- Users can make a better model choice without turning the chat surface into a billing dashboard.

### Edge Cases Found

- Compact metadata is qualitative, not exact per-message billing.

### Deferred

- Any misleading “exact cost per turn” claims.

### Tests Added

- `apps/mobile/src/lib/chat-controls.test.ts`

## Phase F

### What Changed

- Added a compact `Add context` menu next to the composer.
- Implemented truthful insertions for:
  - mentions-style project/thread/CLI context
  - recent workflow context
- Explicitly gated media upload as unavailable in this beta.

### Why It Improves Usability

- Users can enrich the current prompt from the main chat surface without pretending the app already supports hidden attachment types.

### Edge Cases Found

- Context insertion is explicit text today, not a hidden structured attachment channel.

### Deferred

- Media upload and richer workflow attachments until backend support exists.

### Tests Added

- `apps/mobile/src/lib/chat-controls.test.ts`
