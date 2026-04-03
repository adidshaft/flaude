# Interaction Reliability Plan

Status date: 2026-04-03.

## Short Verdict

Flaude is still on the right product path, but the next closure work is no longer broad hardening. It is interaction correctness: every visible control should behave predictably, every input should be escapable, and every nested route should have a clear recovery path.

## Current Baseline

- product identity remains correct: mobile-first AI workspace, not remote desktop
- auth, provider posture, legal routes, AI disclosure, and replay safety are materially stronger than before
- rendered verification exists, but the environment contract around Expo/React Native mocking has drifted and must stay explicit
- the biggest remaining repo-local risk is not product truth drift; it is day-to-day interaction friction and ambiguous recovery

## Highest-Priority Reliability Areas

### 1. Verification baseline

- keep rendered mobile tests trustworthy
- repair `__DEV__` and `TurboModuleRegistry` drift in the test harness
- define what rendered confidence can and cannot prove

### 2. Keyboard and focus escape

- tapping outside inputs should dismiss the keyboard where that matches user intent
- Chat, CLI, inline file editing, More forms, and Sign-in should not trap focus
- keyboard dismissal and modal dismissal must not fight each other

### 3. Back navigation and nested-route recovery

- project detail needs a clear return path
- restored nested routes must not strand the user away from Projects, Chat, or CLI
- deep links and in-surface navigation should preserve enough context to recover safely

### 4. Edit and rename affordances

- visible edit controls must do the thing users reasonably expect
- rename flows should preload current state, save clearly, cancel clearly, and recover safely
- misleading pencil-style affordances should be narrowed, relabeled, or removed

### 5. Fallback and recovery behavior

- failed loads, saves, sends, and build/deploy actions need a clear next step
- stale-session and reconnect failures should recover or fail clearly
- unavailable provider/config state should never leave a dead control that looks active

### 6. Surface simplification

- `More` still has the highest density and the largest chance of mixed-responsibility drift
- secondary chrome in Chat, CLI, and Projects should only survive if it earns its interaction cost

## Working Audit

### Likely unreliable or misleading interactions

- rendered suite environment assumptions are currently fragile enough to fail the whole mobile package
- keyboard-dismiss behavior is inconsistent because core screen scaffolds use `keyboardShouldPersistTaps` but do not define a shared tap-outside dismissal contract
- project detail currently relies on in-surface buttons and shell navigation without an explicit back path of its own
- some pencil/edit icons currently mean “jump to another surface” or “reuse this content” more than true editing
- modal-heavy surfaces rely on backdrop close and button close, but not every focused-input path guarantees an easy escape first

### Keep

- compact shell
- thread-local AI controls
- durable CLI and project continuity
- replay-safe mutation posture

### Simplify

- misleading edit affordances
- operator-heavy density in `More`
- repeated helper text that does not improve the next action

### Remove or gate when necessary

- any visible control that cannot complete reliably
- any surface hint that suggests broader editing, terminal, or deploy capability than the app can honor

### Defer

- full offline mutation queue
- PTY-equivalent recovery
- any claim of broad device certification before the physical-device matrix is actually executed
