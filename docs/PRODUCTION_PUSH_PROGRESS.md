# Production Push Progress

## Baseline

Status: phases 65 through 75 are closed for this cycle; repo-wide `pnpm typecheck`, `pnpm test`, and `pnpm build` are green, while device QA and screen-level render tests remain the main open risks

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
- focused compose still needs device-level QA even after the shared mobile writing-lane extraction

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

### Phases 66-70: Compose, rendering, and project-scope push

Status: completed in code, with route-level render coverage still deferred

What changed:

- extracted chat compose UI into [`apps/mobile/src/components/chat/compose.tsx`](/Users/amanpandey/projects/flaude/apps/mobile/src/components/chat/compose.tsx) so compact and focused compose share the same thread-local truth
- added focused-compose state cues for draft restore, thread-control saves, and same-thread draft persistence
- made focused compose keyboard-aware so long prompts stay usable when the software keyboard is open
- extracted assistant transcript rendering into [`apps/mobile/src/components/chat/transcript.tsx`](/Users/amanpandey/projects/flaude/apps/mobile/src/components/chat/transcript.tsx)
- expanded [`apps/mobile/src/lib/chat-transcript.ts`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/chat-transcript.ts) to derive compact file, command, diff, and result summaries from assistant prose without pretending the backend stores typed tool cards
- expanded [`apps/mobile/src/lib/project-detail.ts`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/project-detail.ts) with a clearer project-root / selected-path / command-focus model
- added [`apps/mobile/src/components/project-scope-card.tsx`](/Users/amanpandey/projects/flaude/apps/mobile/src/components/project-scope-card.tsx) and tightened Projects and Project detail around project-root truth instead of taller duplicated explanation cards
- updated project-to-CLI launch behavior so terminal entry preserves selected project context more explicitly

Why it improved usability:

- longer prompts now have a calmer mobile writing lane without breaking thread-local model or mode state
- assistant turns expose coding-work clues earlier, so users can scan files, commands, and results before reading all prose
- project detail and the projects surface now explain where work lives relative to the project root more directly
- code ownership is cleaner because compose UI, transcript rendering, and project-scope presentation are no longer buried inside one giant screen file each

Edge cases found:

- transcript artifact summaries and diff previews are still presentation-derived from plain text and must stay clearly secondary to the raw message body
- basename and full-path file references can collide, so summaries must keep preferring the fuller root-relative path
- project-root wording must stay honest when no file is selected and when the screen only knows project scope, not a deeper directory
- the mobile repo still lacks a rendered screen-test harness, so open/close route behavior is less protected than the helper layer

Deferred:

- route/component coverage for focused compose open-close-submit behavior on device-sized layouts
- route/component coverage for transcript rendering states and project-detail stale-path pruning
- deeper cleanup of [`apps/mobile/app/(tabs)/runs.tsx`](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/runs.tsx) and later cross-surface restoration work

Tests added:

- transcript helper coverage for basename/full-path dedupe and plain-prose fallback
- draft-store coverage for empty-text thread-local model/mode persistence
- project-location coverage for generic project-root/no-file state

### Phase 71: Chat / Project / CLI cross-surface coherence

Status: helper and navigation layer improved; larger `runs.tsx` screen cleanup still pending

What changed:

- added a shared terminal-route restore helper in [`apps/mobile/src/lib/work-context.ts`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/work-context.ts) so `jobId`, `terminalSessionId`, and `projectId` deep links restore more deterministically
- switched key Chat, Projects, Project detail, and CLI jumps to [`buildRestorableSurfaceHref`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/work-context.ts) so project context carries more consistently across surfaces
- tightened CLI restore behavior so job-linked sessions win without duplicating already-open terminal tabs

Why it improved usability:

- project-linked jumps feel more intentional instead of dropping users into a generic terminal lane
- deep links are less likely to reopen duplicate terminal tabs or lose project scope on the way
- the navigation story is cleaner because route construction is less scattered across screen files

Edge cases found:

- project context should be carried across Chat and CLI, but never forged when a surface truly has no project anchor
- terminal-session route params sometimes arrive before terminal-session lists, so restore logic needs a temporary optimistic hold without turning stale ids into permanent tabs
- `runs.tsx` still owns too much screen logic even after the restore helper extraction

Deferred:

- route-level rendered tests for Chat and CLI restoration
- further breakup of [`apps/mobile/app/(tabs)/runs.tsx`](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/runs.tsx)
- additional continuity polish around background restore and notification-driven entry

Tests added:

- work-context coverage for job/session route restore precedence
- work-context coverage for non-duplicating tab restore and optimistic session preservation while lists are still loading

### Phase 75: Product-truth and usability audit

Status: docs reconciled to current implementation state

What changed:

- updated [`docs/UX_BACKLOG.md`](/Users/amanpandey/projects/flaude/docs/UX_BACKLOG.md) so already-shipped compose/rendering/project-scope work is no longer treated as missing
- updated [`docs/EDGE_CASE_REGISTER.md`](/Users/amanpandey/projects/flaude/docs/EDGE_CASE_REGISTER.md) to reflect the new route-restore helper, the remaining project-scope gap in Chat and CLI, and the still-open rendered screen-test harness blind spot
- kept [`docs/TESTING.md`](/Users/amanpandey/projects/flaude/docs/TESTING.md) and this progress log aligned with the current helper-heavy verification posture

Why it improved usability:

- the next push now has a cleaner backlog instead of re-solving already-completed work
- remaining risks are easier to prioritize because the docs now distinguish shipped fixes from unresolved production gaps

Edge cases found:

- route continuity is stronger in code than in current render-level verification
- project-root truth is clear in Projects and Project detail, but still not equally visible in Chat and CLI

Deferred:

- rendered mobile route tests
- further `runs.tsx` screen decomposition
- final physical-device QA for focused compose, heavy-workspace density, and restore/reconnect continuity

Tests added:

- none in this docs-only audit pass

### Phases 71-75: Cross-surface audit, production hardening, and final truth pass

Status: completed through verification and documentation alignment

What changed:

- re-audited route and restore behavior against [`apps/mobile/src/lib/work-context.ts`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/work-context.ts) and [`apps/mobile/src/lib/notification-routing.ts`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/notification-routing.ts)
- moved more chat/project/terminal jumps onto shared restorable href helpers and centralized terminal route restore state in [`apps/mobile/src/lib/work-context.ts`](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/work-context.ts)
- confirmed the current canonical surface model still matches the intended product shell instead of drifting back toward hidden tabs or remote-desktop framing
- updated [`docs/CHAT_RENDERING_MODEL.md`](/Users/amanpandey/projects/flaude/docs/CHAT_RENDERING_MODEL.md), [`docs/PROJECT_WORKING_DIRECTORY_MODEL.md`](/Users/amanpandey/projects/flaude/docs/PROJECT_WORKING_DIRECTORY_MODEL.md), [`docs/TESTING.md`](/Users/amanpandey/projects/flaude/docs/TESTING.md), [`docs/UX_BACKLOG.md`](/Users/amanpandey/projects/flaude/docs/UX_BACKLOG.md), and [`docs/EDGE_CASE_REGISTER.md`](/Users/amanpandey/projects/flaude/docs/EDGE_CASE_REGISTER.md) to reflect the shipped compose/rendering/project-scope behavior
- reran full repo verification on the current branch head

Why it improved usability:

- the product story is now tighter: Chat, Project detail, Projects, and restore flows all point at the same mobile-first workspace model
- terminal deep links and follow-up jumps now share one restore path instead of duplicating route-state glue inside the terminal screen
- the backlog no longer overstates issues that were already addressed in the compose/rendering/project-scope push
- the remaining risks are now mostly practical ones: device QA, heavy-workspace density, CLI/Home first-screen focus, and the lack of rendered mobile screen tests

Edge cases found:

- focused compose is functionally correct in code, but still needs narrow-device keyboard QA
- structured assistant summaries are truthful because they stay message-derived first, but they still need route-level rendering coverage
- project-root and command-focus truth is strong on Projects and Project detail, but Chat and CLI still rely more on surrounding context than a shared visible scope card

Deferred:

- deeper cleanup of [`apps/mobile/app/(tabs)/runs.tsx`](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/runs.tsx)
- heavier Home and CLI return-to-work tuning
- a React Native rendered screen-test harness
- manual phone-sized QA for focused compose, dense transcript replies, and heavy-workspace scanning

Tests added:

- no new automated tests in this final audit phase
- repo-wide verification rerun:
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm build`
