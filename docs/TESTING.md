# Production Push Testing

## Current Phase Focus

This document now covers the production-push cycle beginning at phases 65-75 while preserving the earlier mobile-shell regression gates.

## Automated Gates

Run from `/Users/amanpandey/projects/flaude`:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Regression Focus

### Home

- return-to-work hierarchy makes the most relevant action obvious
- section collapse defaults and persisted collapse state remain consistent
- empty/loading/error states stay compact and calm
- blocked, failed, queued, active, and completed work classification stays accurate

### Chat

- project-grouped thread navigation remains stable under large sets
- current thread restoration remains correct after refresh or context change
- per-thread provider/model switching restores correctly when changing threads
- per-thread `Planning` and `Fast` modes restore correctly after draft restore and app resume
- focused/full-screen compose preserves:
  - the same draft
  - thread-local model
  - thread-local mode
  - add-context state
  - a clear exit path
- focused/full-screen compose open and close behavior does not silently reset the current draft
- linked CLI and deployment actions route to the right destination
- multi-linked CLI session selection does not jump arbitrarily
- add-context options stay truthful:
  - mentions/workflow insertion works
  - media stays clearly gated while unsupported
- long chat composition can expand without hiding the current workspace/project/thread context
- structured assistant replies keep file references and work summaries distinct from the main transcript body
- structured assistant rendering falls back cleanly to plain prose when richer derivation is unavailable
- coding-work summaries do not imply diff or file-action truth that the transcript does not actually support

### CLI

- active session selection remains stable through refresh and deep links
- create/resume/reopen/archive flows stay truthful and distinct
- command composer busy and disabled states prevent duplicate anxiety
- history reuse and recent-session access remain correct
- project-targeted terminal language does not imply persistent cwd restore

### Projects

- project root remains visible and truthful
- selected file path stays root-relative
- selected file directory and command-focus language stay explicit
- recent files and quick access remain stable through draft restore
- project-to-chat and project-to-CLI actions preserve the active project context

### More

- visible quick actions remain `Usage`, `Account`, and role-aware `Control Center`
- unauthorized users do not see operator-only affordances
- quick-action copy does not imply in-app billing or unsupported admin actions

### Resilience

- workspace-scoped collapse, thread, and terminal selections survive app resume
- reconnect and stale-query refresh preserve the last useful context
- duplicate taps and duplicate notification/deep-link opens do not stack broken state
- missing structured chat metadata falls back gracefully instead of blanking the assistant turn
- missing project file or stale file data falls back to honest recovery messaging

### Heavy Workspace

- Home, Chat, and CLI remain scannable with many projects, threads, sessions, and jobs
- high-volume screens do not regress into excessive vertical fatigue
- project-root / working-directory labels still make sense when hopping between project detail, chat, and terminal

## Manual Mobile Pass

Verify these flows on a phone-sized screen:

1. Open app to `Home` and identify the next likely action in a few seconds.
2. Continue a recent thread from `Home`.
3. Switch projects and threads quickly from `Chat`.
4. Change the chat model for one thread, switch threads, and confirm the original thread restores its own model.
5. Change `Planning` / `Fast` for one thread, switch threads, and confirm the original thread restores its own mode.
6. Use `Add context` and confirm only truthful options are actionable.
7. Jump from `Chat` into a linked CLI session, including a thread with multiple linked sessions.
8. Start a new terminal tab from `CLI`.
9. Resume, rename, archive, and reopen CLI sessions without losing clarity.
10. Open `Usage`, `Account`, and `Control Center` from `More` with the correct role-aware visibility.
11. Reopen the app after backgrounding and confirm Home, Chat, and CLI restore useful prior context.
12. Start a longer chat turn and confirm the compose experience can expand without losing the visible context row or the exit path.
13. Review a structured assistant response and confirm any file references or work summaries are still obviously tied to the selected project.
14. Open a project, jump to terminal, then return to chat and confirm the project-root / working-directory story still feels like one shared context.
15. Deep-link into chat, project, and CLI routes and confirm the restored context still matches the visible project, thread, and session selection.
16. Switch a thread's model and conversation mode, open focused compose, close it, and confirm the same thread-local controls and draft are intact.
17. Inspect a coding-heavy assistant reply and confirm file/action/command summaries are easier to scan without bloating the first screenful.
18. Open a project file, note its directory, jump to CLI, and confirm the UI speaks in terms of project scope or command focus rather than persistent cwd.

## Truth Checks

- CLI never implies unrestricted PTY, cursor control, or remote-desktop behavior.
- Empty states always explain the next truthful action.
- Deployment/build entry points do not promise unsupported project behavior.
- More does not leak operator-only controls to non-operators.
- Chat mode copy never claims provider-native reasoning controls when the backend is only applying prompt/runtime bias.
- Model metadata in Chat stays qualitative and compact instead of pretending to show exact per-turn billing.
- Fullscreen compose copy never hides the context row or exit affordance.
- Structured assistant summaries never imply file or work ownership outside the active project.
- Project-root and working-directory copy never claims shell semantics that the backend does not preserve.
