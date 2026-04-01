# Next 10 Phases Plan

## Current-State Audit

### Already Strong

- The visible shell already matches the required top-level model: `Home / Chat / CLI / More`.
- Shared mobile work-context state is real and durable across workspace, project, thread, and terminal selections.
- Terminal sessions already support durable replay, rename, archive, and safe deep-link restoration.
- Provider/runtime, pricing, and release-posture truth are materially stronger than prototype-level UI copy.
- Hidden secondary routes still preserve deep links and older notification payloads instead of breaking them.

### Still Clumsy

- Home is denser than before, but it still needs a clearer “return to work” hierarchy and better default section behavior.
- Gemini’s compaction pass improved density, but Chat and CLI now hide too much navigation behind sidebars and menu taps.
- Chat still makes project/thread switching feel one step farther away than it should on a phone.
- CLI is more honest than before, but the active-session model is still too management-shaped when it should feel input-first.
- More is compact, but the quick-action cluster is currently under-explained and not role-aware enough in the visible affordance layer.

### Still Backend-Shaped

- Chat still over-exposes provider/runtime mechanics on the main working surface instead of keeping them compactly secondary.
- Deployment/build visibility still depends on raw job surfaces more than clear mobile workflow entry points.
- CLI status is accurate, but active/resumable/archived session distinctions are still too close together in the interaction model.
- Some empty states still fall back to branded placeholder treatment rather than truthful actionable recovery.

### Current Surfaces That Still Waste Space

- Home still spends too much vertical room before the user reaches the most actionable sections.
- Chat’s header compacted well, but it now hides current context and thread switching behind a sidebar-first pattern.
- CLI currently uses a large empty state when no session is selected instead of offering a compact “start or resume” workbench.
- More uses minimal icon rows, but not enough structure to distinguish `Usage`, `Account`, and `Control Center` at a glance.

### First Mobile Friction Users Will Feel

- Returning to the app does not always make the next likely action obvious quickly enough.
- Thread hopping in a busy workspace still costs too many taps.
- Multi-session CLI work is durable, but the active tab is not always prominent enough.
- Linked chat-to-CLI transitions are present, but multi-link resolution is still too implicit.
- Dense workspaces risk scrolling fatigue because high-volume states need stronger prioritization and collapse behavior.

## Phase 41-51 Delivery Order

### Phase 41: Home Dashboard V2

- Refine Home into the best “return to work” surface.
- Clarify next likely action, improve card hierarchy, and set calmer default expansion rules.
- Strengthen the distinction between attention items, active work, recent work, and usage posture.

### Phase 42: Chat Project / Thread Navigation V2

- Improve project-grouped thread scanning with updated-time, activity, and current-thread cues.
- Reduce tap count for thread switching without making Chat feel like a file browser.
- Keep project-centric navigation visible even when the transcript remains primary.

### Phase 43: Chat-Linked Workflow Actions

- Improve direct jumping from chat into linked CLI sessions and relevant deployment/build status.
- Add a clearer selector when one thread references multiple terminal sessions.
- Keep linked context compact and secondary to conversation.

### Phase 44: CLI Workbench V3

- Make the command composer, session selector, and truthful capability labels more obvious.
- Replace passive or brand-heavy empty states with compact action-first recovery.
- Improve busy, blocked, and disabled-state clarity around command submission.

### Phase 45: Parallel CLI Session Ergonomics

- Promote active session switching into the main CLI surface instead of hiding it behind the sidebar.
- Better separate active, resumable, and archived sessions.
- Improve rename, archive, reopen, and command-history reuse flows for phone-sized screens.

### Phase 46: Deployment And Project Quick Actions

- Pull project/deployment continuation paths closer to Home and Chat.
- Keep dedicated routes for compatibility, but make them clearly secondary.
- Improve “continue latest project” and “open deployment history” affordances.

### Phase 47: More Menu V2

- Make the lower-left secondary hub clearer, lighter, and more role-aware.
- Distinguish `Usage`, `Account`, and `Control Center` more clearly in copy and visual treatment.
- Keep operator-only controls gated in both visibility and language.

### Phase 48: Compact UI System Pass

- Tighten typography, spacing, row heights, icon sizing, and collapse behavior consistently across all four top-level surfaces.
- Preserve calm whitespace around the primary reading surfaces while fitting more useful information on screen.

### Phase 49: Mobile Resilience And Continuity V2

- Preserve section collapse state, selected thread, selected terminal tab, and secondary panels through resume and reconnect.
- Improve duplicate-tap protection, refresh honesty, and stale-state cues.

### Phase 50: Heavy-Workspace And Low-Space Polish

- Tune busy workspace behavior for many projects, threads, CLI sessions, and dense Home content.
- Reduce scrolling fatigue with stronger prioritization, compact affordances, and better high-volume defaults.

### Phase 51: Full Usability And Truth Pass

- Re-audit the major journeys after the 41-50 refinements land.
- Narrow or relabel anything that still overstates backend capability.
- Update progress, backlog, workflow, testing, and edge-case docs with the remaining truth gaps.
