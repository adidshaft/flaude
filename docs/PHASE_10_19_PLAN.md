# Phase 10-19 Plan

## Guiding Rule

Ship product-quality mobile usability improvements without pretending the backend can do more than it really can.

## Phase Sequence

### Phase 10: IA Reset

- Promote `Terminal` and `Projects` to top-level surfaces.
- Add a canonical mobile context model and reusable selectors.
- Keep legacy deep links working while shifting the canonical path away from `runs`.
- Add route/deep-link/workspace-switch test coverage for the new context model.

### Phase 11: Chat Workbench

- Make chat conversation-first.
- Keep workspace/project/thread/model visible.
- Persist drafts at workspace + project + thread scope.
- Make project/thread switching fast and in-place.

### Phase 12: Terminal Workbench

- Replace run-browser framing with command-workbench framing.
- Add visible current project/session/job context and honest input posture.
- Implement durable terminal tabs with mobile-safe create/switch/rename/archive flows.
- Follow up with command-history polish, better long-output ergonomics, and clearer interactive-input limitation copy.

### Phase 13: Terminal Session Protocol

- Introduce first-class terminal session entities and replay-safe protocols.
- Add session lifecycle endpoints and duplicate-command protection.
- Move from watched jobs toward real durable terminal sessions.
- Follow up with richer replay cursors, deeper cancel ergonomics, and capability-matrix alignment before Phase 17 closes execution truth gaps.

### Phase 14: Projects Workbench

- First pass now includes project search/filtering, quick-access recent files, and workspace+project-scoped project draft recovery.
- Keep editor/body loading lazy and mobile-friendly.
- Follow up with large-project ergonomics, conflict-resolution UX, and richer multi-file editing once the lightweight workbench path is stable.

### Phase 15: Build / Preview / Deploy Pipeline

- Show preflight blockers before build/deploy.
- Make artifact history and truth labels clearer.
- Keep preview/deploy language honest for the current MVP backend.

### Phase 16: Usage / Pricing Truth

- Add a versioned pricing source of truth.
- Unify estimate/pending/settled/reversed/drift language and logic.
- Add per-thread/project/terminal usage attribution and preflight cost hints.

### Phase 17: Execution Hardening

- Tighten execution capability claims and enforcement.
- Publish an explicit capability matrix.
- Gate or remove terminal claims that the current sandbox cannot enforce safely.

### Phase 18: Security / Abuse / Operator v2

- Clean up logging posture.
- Improve risk-event acknowledgement and resolution flow.
- Keep operator tools strong but off the main user path.

### Phase 19: Polish / Device Quality

- Improve loading/empty/retry/background recovery polish.
- Document minimum/recommended device classes and current caveats.
- Tighten keyboard, safe-area, and poor-network handling.

## Cross-Phase Architectural Rules

- Reuse shared mobile primitives and stores.
- Prefer durable server truth over optimistic client-only behavior.
- Treat old routes and old notification payloads as compatibility input, not canonical output.
- Never present the terminal as unrestricted PTY shell access until the backend can enforce that honestly.

## Verification Bar

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
- targeted mobile state-recovery and route-selection tests
- updated manual QA flows in `TESTING.md`
