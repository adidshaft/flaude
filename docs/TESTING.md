# Phase 41-51 Testing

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
- linked CLI and deployment actions route to the right destination
- multi-linked CLI session selection does not jump arbitrarily
- add-context options stay truthful:
  - mentions/workflow insertion works
  - media stays clearly gated while unsupported
- long chat composition can expand without hiding the current workspace/project/thread context
- structured assistant replies keep file references and work summaries distinct from the main transcript body

### CLI

- active session selection remains stable through refresh and deep links
- create/resume/reopen/archive flows stay truthful and distinct
- command composer busy and disabled states prevent duplicate anxiety
- history reuse and recent-session access remain correct

### More

- visible quick actions remain `Usage`, `Account`, and role-aware `Control Center`
- unauthorized users do not see operator-only affordances
- quick-action copy does not imply in-app billing or unsupported admin actions

### Resilience

- workspace-scoped collapse, thread, and terminal selections survive app resume
- reconnect and stale-query refresh preserve the last useful context
- duplicate taps and duplicate notification/deep-link opens do not stack broken state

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

## Truth Checks

- CLI never implies unrestricted PTY, cursor control, or remote-desktop behavior.
- Empty states always explain the next truthful action.
- Deployment/build entry points do not promise unsupported project behavior.
- More does not leak operator-only controls to non-operators.
- Chat mode copy never claims provider-native reasoning controls when the backend is only applying prompt/runtime bias.
- Model metadata in Chat stays qualitative and compact instead of pretending to show exact per-turn billing.
- Fullscreen compose copy never hides the context row or exit affordance.
- Structured assistant summaries never imply file or work ownership outside the active project.
