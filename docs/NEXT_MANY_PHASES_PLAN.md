# Next Many Phases Plan

## Current-State Audit

### Already Strong

- The visible shell is already stable at `Home / Chat / CLI / More`.
- Work-context state already restores workspace, project, thread, and CLI selections durably.
- Provider readiness, runtime posture, pricing, and release truth remain product-grade rather than prototype-grade.
- CLI already preserves durable multi-session continuity without pretending to be a full PTY shell.

### Still Clumsy

- Chat still needs one more pass to make thread switching feel lighter than the overflow sidebar.
- Home is denser than before, but heavy-workspace prioritization still needs tuning.
- CLI handles multi-session work honestly, but very busy session sets still need stronger overflow behavior.
- More is compact, but deeper secondary panels still need decluttering.

### Still Wastes Space

- Some first-screenful cards still repeat helper copy after the action pattern is already learned.
- Busy workspace lists still spend too many rows on low-priority items before surfacing the most likely next action.
- Chat controls were previously too tall and too far from the composer; this cycle closes that gap.

### Heavy-Workspace Risks

- Large project/thread sets can still push routine switching back toward overflow navigation.
- Home needs smarter defaults for blocked work, active work, and recent completions under high-volume state.
- CLI still needs stronger visual separation between active, resumable, and archived tabs when counts grow.

## Immediate Delivery Track

### Phase A: Chat Control-Row Redesign

- Keep the transcript and composer primary.
- Add compact composer-adjacent controls for:
  - conversation mode
  - model/provider
  - add context
- Remove bulky model-management UI from the main transcript flow.

### Phase B: Per-Thread Model Persistence

- Treat provider/model as thread-local state first, not workspace-global state.
- Allow switching a thread’s model directly from Chat.
- Restore the correct provider/model automatically when changing threads.

### Phase C: Per-Thread Conversation Mode Persistence

- Add durable per-thread `Planning` and `Fast` modes.
- Restore the selected mode after thread switching, app resume, and draft recovery.

### Phase D: Runtime Wiring

- Wire `Planning` and `Fast` into the runtime truthfully.
- Current truthful implementation target:
  - planning preserves a larger working set and fuller response budget
  - fast reduces working-set and output budget for lower-latency bias
- Do not claim provider-native reasoning controls unless the backend actually exposes them.

### Phase E: Cost And Capability Visibility

- Keep Usage and billing posture visible in `More / Usage`.
- Show compact cost/readiness metadata near the Chat composer without turning Chat into an admin surface.
- Keep cost language qualitative:
  - cheap / balanced / expensive
  - live / mock / disabled / staged off

### Phase F: Add-Context Menu

- Add a compact composer-adjacent menu for context insertion.
- Keep only truthful options visible.
- Gate unavailable inputs explicitly instead of implying hidden attachment support.

## Follow-On Track

### Phase 48

- compact system consistency across Home, Chat, CLI, and More

### Phase 49

- resume, reconnect, and continuity polish

### Phase 50

- heavy-workspace and low-space behavior tuning

### Phase 51

- full usability and truth re-audit

### Phase 52-64

- Home intelligence tuning
- deeper Chat productivity and quick-switch patterns
- higher-volume CLI management
- project/deployment workflow convergence
- More cleanup
- activity continuity
- mobile jump sheet
- weak-network polish
- device-envelope and performance tightening
- end-to-end workflow hardening
- RC-quality UX and truth pass
