# Production Push Plan

This plan defines phases 65-75 for the current mobile production-push cycle.

## Current Audit

### Still On The Right Path

- The visible shell already matches the intended product model: `Home / Chat / CLI / More`.
- Home already behaves like a return-to-work surface rather than a generic dashboard.
- Chat already preserves per-thread model choice, per-thread `Planning` / `Fast`, add-context, and a focused compose path.
- CLI already behaves like a durable command workbench with truthful non-PTY limits.
- Project detail already exposes file browsing, editing, preview posture, and a first pass at project-root truth.
- Release, capability, provider, pricing, and execution-posture docs are materially more truthful than prototype-level copy.

### What Still Falls Short

- Chat still feels too much like plain transcript reading when coding work has clearer file, command, and result shape.
- Focused compose is useful, but it still feels like an expanded modal instead of a truly mobile-native writing lane.
- Project-root and selected-file context are truthful but still too implicit and too card-heavy for fast scanning.
- Cross-surface continuity exists, but too much of it still depends on giant screen files instead of clearer shared view models.
- Error, stale, and partial-data handling in touched flows is still more functional than polished.

### Most Prototype-Like Areas

- `apps/mobile/app/(tabs)/chat.tsx`
- `apps/mobile/app/(tabs)/runs.tsx`
- `apps/mobile/app/project/[id].tsx`
- ad hoc chat transcript parsing in `apps/mobile/src/lib/chat-transcript.ts`
- duplicated screen-level context and control-row composition around Chat and Projects

### Cleanup Targets

- Extract focused chat subviews for transcript rendering, compose controls, and coding-work artifact summaries.
- Clarify the project working-directory model in helpers first, then render it more compactly in project surfaces.
- Keep route/deep-link continuity centralized in shared helpers instead of growing more screen-local glue.
- Add tests around thread-local compose persistence, structured rendering fallback, project-root truth, and missing-data resilience.
- Keep the first screenful calm by preferring compact rows, chips, and collapsible artifact sections over new tall cards.

## Phase Map

### Phase 65: Implementation audit and cleanup map

- create the production-push plan, progress log, chat rendering model, and project working-directory model
- lock the current truth baseline before implementation
- identify oversized screen files and highest-risk UX gaps

### Phase 66: Focused/full-screen compose polish

- turn focused compose into a stronger long-form mobile writing lane
- preserve draft, thread-local model, thread-local mode, and add-context state
- make open/close transitions obvious and low-friction

### Phase 67: Chat assistant response rendering v2

- promote truthful structure when it can be derived safely
- separate prose from coding-work artifacts more clearly
- keep plain-text fallback honest when richer data is unavailable

### Phase 68: File-change and work-summary presentation

- add compact file/action summaries and command/result sections in assistant turns
- render small diff previews only when the underlying message truth supports them
- keep the first screenful calm and scannable

### Phase 69: Project working-directory model

- define one truthful project-root / selected-path / command-focus model
- keep the distinction clear between project scope and persistent shell cwd
- expose the model consistently in helpers, project detail, chat, and CLI entry points where needed

### Phase 70: Project detail workflow polish

- reduce card sprawl and sharpen the first screenful
- make root/path context, recent files, file status, preview posture, and related chat/CLI actions easier to scan
- preserve mobile-friendly editing and quick navigation

### Phase 71: Chat/Project/CLI cross-surface coherence

- make transitions feel like one product instead of stitched screens
- preserve explicit context across chat, project, and CLI hops
- keep legacy and notification restore routes canonical

### Phase 72: Screen-file cleanup and shared abstractions

- reduce giant screen files where it improves maintainability
- extract honest shared components and view-model helpers
- avoid over-abstracting or inventing a fake design system layer

### Phase 73: Compact design and reading-surface refinement

- keep richer chat output minimal, readable, and compact
- reduce tall headers, oversized cards, and repeated control rows
- preserve whitespace around the main reading and writing surfaces

### Phase 74: Production-readiness state and error polish

- improve stale-state, retry, empty, and partial-failure behavior in touched flows
- keep unavailable capability labels explicit
- ensure missing structured data falls back cleanly

### Phase 75: Full product-truth and usability pass

- re-audit Home, Chat, CLI, and Project detail after the implementation lands
- update progress, rendering, working-directory, backlog, testing, and edge-case docs
- keep the final repo state closer to production without widening unsupported capability claims

## Delivery Rules

- every functional milestone must leave the repo green on:
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm build`
- docs must move with behavior, especially where UI wording creates capability claims
- structured chat rendering must remain presentation-derived unless the backend gains richer typed transcript parts
- project working-directory language must stay scoped to project root, selected file directory, or command focus
- CLI must remain clearly framed as durable non-PTY command work, not a full shell
