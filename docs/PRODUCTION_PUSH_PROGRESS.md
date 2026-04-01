# Production Push Progress

## Baseline

Status: phase 65 baseline documented, implementation not yet started

## Current Product Assessment

### We Are Still On The Intended Path

- Flaude already behaves like a mobile-first coding workspace rather than a remote desktop.
- The visible shell is already stable and correct for this cycle: `Home / Chat / CLI / More`.
- Home, Chat, CLI, and Project detail all now carry more truthful workspace, project, and execution posture than earlier iterations.
- Per-thread model and conversation mode are real and should be preserved, not redesigned away.

### What Already Matches The Vision

- return-to-work Home behavior
- project/thread-centric chat
- per-thread model selection
- per-thread `Planning` / `Fast`
- focused compose entry point
- durable CLI sessions and replay
- project file browsing and editing
- truthful project-root and workflow posture language
- truthful provider, release, usage, and capability docs

### What Still Feels Too Prototype-Like

- `apps/mobile/app/(tabs)/chat.tsx` is too large and mixes transcript UI, compose UI, thread selection, and linked-workflow state
- `apps/mobile/app/(tabs)/runs.tsx` is too large and mixes session restore, command workbench, replay, and management controls
- `apps/mobile/app/project/[id].tsx` is too large and still too card-shaped for faster file/workflow scanning
- assistant responses are still too dependent on plain text reading even when the content clearly contains coding-work structure
- focused compose still feels like duplicated chat UI rather than one promoted writing experience

### Current Cleanup Pressure

- `apps/mobile/app/(tabs)/chat.tsx`: 1700+ lines and carrying too many responsibilities
- `apps/mobile/app/(tabs)/runs.tsx`: 1100+ lines and still too session-management-heavy
- `apps/mobile/app/project/[id].tsx`: 800+ lines and still spreading path/root context across too many sections
- `apps/mobile/app/(tabs)/index.tsx`: calmer than earlier passes, but still broad enough to deserve restraint on new scope
- `apps/mobile/src/components/work-context.tsx`: useful shared layer, but the current card/list shape is still a little tall for denser workflow surfaces

### Highest-Value Push Goals

1. Make long-form chat composition feel excellent on a phone.
2. Make assistant turns easier to scan for actual coding work.
3. Make project root and selected-file context easier to understand.
4. Reduce oversized screen-file risk without introducing fake abstractions.
5. Improve fallback, stale, and partial-failure behavior in touched flows.

## Phase Log

### Phase 65: Audit and docs scaffold

Status: completed

What changed:

- audited the current product against the live repo and current docs
- confirmed the product is already aligned with the intended mobile-first workspace direction
- identified the main weak points for this cycle:
  - oversized mobile screen files
  - chat rendering that is still too plain for coding work
  - focused compose that still feels modal-first
  - project-root context that is truthful but too implicit

Edge cases already flagged:

- structured rendering must never imply backend-owned tool payloads that do not exist
- working-directory copy must not imply persistent shell cwd restore
- compose expansion must preserve draft, thread controls, add-context state, and a clear exit path
- cross-surface transitions must not silently swap project, thread, or terminal focus

Deferred from baseline:

- physical-device visual QA
- chaos-style failure-mode coverage beyond the touched flows
- any widening of backend capabilities beyond the current truthful posture

Tests added:

- none in this baseline doc phase
