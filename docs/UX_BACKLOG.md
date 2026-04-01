# UX Backlog

## Ranked Usability Issues

| Rank | Problem | User impact | Complexity |
| --- | --- | --- | --- |
| 1 | Home does not yet make the next likely action obvious enough for return-to-work use | high | medium |
| 2 | Chat project/thread switching is still too sidebar-dependent on a phone | high | medium |
| 3 | Chat does not yet explain multi-linked CLI references clearly | high | medium |
| 4 | CLI still hides too much session switching behind the sidebar instead of the main workbench | high | medium |
| 5 | CLI empty state is still too placeholder-shaped instead of action-shaped | high | low |
| 6 | More quick actions are present but not role-aware enough in the visible entry layer | high | low |
| 7 | Some current-context cues regressed during compaction and now feel too hidden | high | medium |
| 8 | Home section defaults and ordering are not yet tuned for heavy daily use | medium | low |
| 9 | Build/deploy continuation paths still feel more backend-routed than workflow-native | medium | medium |
| 10 | Busy workspaces risk scroll fatigue across Home, Chat, and CLI | medium | medium |
| 11 | Active/resumable/archived CLI sessions are truthful but still too easy to conflate | medium | medium |
| 12 | Large project/thread sets need stronger scan cues for updated time and activity state | medium | medium |
| 13 | Some empty states still spend precious mobile space on branding over recovery | medium | low |
| 14 | Home collapse behavior is inconsistent and risks hiding useful sections too aggressively | medium | low |
| 15 | More still needs clearer distinction between usage truth, personal account controls, and operator controls | low | low |

## Top IA / Workflow Mismatches

| Rank | Current mismatch | Desired correction |
| --- | --- | --- |
| 1 | Home summarizes broadly but does not yet prioritize “what should I do next?” strongly enough | promote a clear return-to-work hierarchy |
| 2 | Chat thread navigation is project-grouped but still too hidden inside the sidebar | surface faster project/thread access in the main Chat surface |
| 3 | Chat jumps to the first linked CLI session even when multiple sessions may exist | require a clearer session-choice path |
| 4 | CLI is truthful but still too session-management-heavy in the first screenful | make composer and active tab strip primary |
| 5 | More shows three actions, but Control Center is not sufficiently role-aware at the visible entry point | gate and label it more clearly |
| 6 | Empty states still sometimes imply “nothing here” instead of “start or resume here” | make empty states action-first |
| 7 | Project and deployment continuation still depends on deeper routes too early | surface compact quick actions from Home and Chat |
| 8 | Density is improved, but context visibility dipped in some screens | restore compact context cues without losing calm density |
| 9 | Heavy-workspace behavior is not yet tuned for many threads or many terminal tabs | strengthen high-volume scan patterns |
| 10 | Reconnect/resume continuity is supported by state, but not always obvious in the UI | preserve and reflect prior context more explicitly |

## Phase 41-51 Delivery Order

1. Home return-to-work hierarchy and collapse tuning
2. Chat project/thread scan cues and lower-tap switching
3. Chat-linked CLI and deployment action refinement
4. CLI active-tab visibility and input ergonomics
5. CLI parallel-session clarity and history reuse
6. Project/deployment continuation actions
7. More role-aware secondary hub polish
8. Compact system consistency pass
9. Resume/reconnect continuity pass
10. Heavy-workspace and full truth re-audit
