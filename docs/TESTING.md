# Phase 30-40 Testing

## Automated Gates

Run from `/Users/amanpandey/projects/flaude`:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## New Regression Focus

### Route And IA

- visible top-level shell renders `Home`, `Chat`, `CLI`, and `More`
- hidden `projects`, `usage`, `terminal`, `runs`, and `inbox` routes stay available internally
- `/(tabs)/runs` still canonicalizes safely into the CLI workbench path

### Home

- dense summary helpers correctly classify:
  - active chats
  - active CLI sessions
  - recent builds/deploys
  - blocked/failed items
  - work completed in the last 24 hours
- empty/loading/error states remain explicit

### Chat

- project-grouped thread lists preserve collapse state
- quick-jump actions restore the correct project/thread/session context
- linked terminal references route into the selected CLI session

### CLI

- new-session creation preserves current workspace/project scope
- active vs recent session grouping stays accurate
- selected session restoration survives refresh/reconnect

### More

- quick-action menu shows `Usage`, `Account`, and `Control Center`
- control-center visibility stays role-aware
- usage/account navigation does not overstate billing or admin capability

### Resilience

- workspace changes sanitize stale project/thread/session selections
- reconnect and stale-query states preserve the last useful screen context
- duplicate notification or deep-link opens do not stack routes

## Manual Mobile Pass

Verify these flows on a phone-sized screen:

1. App opens to `Home` and communicates current workspace state in a few seconds.
2. `Chat` opens as the second tab and shows project-aware thread switching.
3. A chat can jump into the relevant CLI session when terminal context exists.
4. `CLI` opens as the visible third tab and feels input/output-first.
5. `More` exposes quick actions for `Usage`, `Account`, and `Control Center`.
6. Hidden secondary routes still work when opened by notifications or existing links.

## Truth Checks

- CLI copy never implies PTY or remote-desktop capability.
- Usage copy never implies in-app billing changes.
- Control Center copy remains role-aware and operator-scoped.
- Build/deploy copy remains tied to the actual project capability matrix.
