# UX Backlog

## Ranked Usability Issues

| Rank | Problem | User impact | Complexity |
| --- | --- | --- | --- |
| 1 | Home does not yet make the next likely action obvious enough for return-to-work use | high | medium |
| 2 | Chat project/thread switching is lighter than before but still too dependent on overflow tools in very busy workspaces | high | medium |
| 3 | CLI still hides too much session switching behind overflow management instead of the main workbench | high | medium |
| 4 | Busy workspaces still risk scroll fatigue across Home, Chat, and CLI | high | medium |
| 5 | Large project/thread sets need stronger scan cues for updated time and activity state | medium | medium |
| 6 | Active/resumable/archived CLI sessions are truthful but still too easy to conflate under high counts | medium | medium |
| 7 | Home section defaults and ordering are not yet tuned for heavy daily use | medium | low |
| 8 | Build/deploy continuation paths still feel more backend-routed than workflow-native | medium | medium |
| 9 | Chat model/mode chips and focused compose still need real-device QA under narrow widths, long labels, and keyboard transitions | medium | low |
| 10 | Add-context is now truthful, but attachment depth is still narrow and explicitly gated | medium | medium |
| 11 | Some empty states still spend precious mobile space on branding over recovery | medium | low |
| 12 | More still needs clearer distinction between usage truth, personal account controls, and operator controls | low | low |
| 13 | Chat and CLI still do not surface enough always-visible scope context in the first screenful | low | medium |
| 14 | Home collapse behavior can still hide useful sections too aggressively in edge cases | low | low |
| 15 | Compact metadata lines in Chat could still overrun on smaller Android devices without more truncation tuning | low | low |
| 16 | Focused compose is in place now, but narrow-device keyboard behavior and long-label QA still need a physical-device pass | low | low |
| 17 | Assistant replies now have structured summaries, but diff-style previews are still narrow and route-level render coverage is still thin | low | medium |
| 18 | Project-root / working-directory truth is much clearer in Projects and Project detail, but Chat and CLI still need the same compact visible scope cue | low | medium |

## Top IA / Workflow Mismatches

| Rank | Current mismatch | Desired correction |
| --- | --- | --- |
| 1 | Home summarizes broadly but does not yet prioritize “what should I do next?” strongly enough | promote a clear return-to-work hierarchy |
| 2 | Chat thread navigation is project-grouped but still leans on overflow tooling under heavy load | surface faster project/thread access in the main Chat surface |
| 3 | CLI is truthful but still too session-management-heavy in the first screenful | make composer and active tab strip primary |
| 4 | Chat now has per-thread model and mode controls, but they must stay compact and composer-adjacent as the screen tightens further | preserve chip-style controls instead of pushing them back into settings |
| 5 | More shows three actions, but Control Center is not sufficiently role-aware at the visible entry point | gate and label it more clearly |
| 6 | Empty states still sometimes imply “nothing here” instead of “start or resume here” | make empty states action-first |
| 7 | Project and deployment continuation still depends on deeper routes too early | surface compact quick actions from Home and Chat |
| 8 | Density is improved, but context visibility dipped in some screens | restore compact context cues without losing calm density |
| 9 | Heavy-workspace behavior is not yet tuned for many threads or many terminal tabs | strengthen high-volume scan patterns |
| 10 | Reconnect/resume continuity is more deterministic now, but it is still not always obvious in the UI | preserve and reflect prior context more explicitly |
| 11 | Chat fullscreen compose and structured summaries now exist in the main workflow, but they still need device QA and heavy-workspace tuning | verify the new lane on real devices and keep it compact under denser usage |

## Post-Push Delivery Order

1. Tune Home return-to-work hierarchy and collapse defaults under heavier daily use.
2. Continue reducing Chat and CLI dependence on overflow navigation in busy workspaces.
3. Tune CLI high-volume session management and overflow handling.
4. Verify focused compose, compact metadata rows, and structured summaries on narrow real devices.
5. Add a rendered mobile screen-test harness for stateful routes.
6. Improve project/deployment continuation actions from Home and Chat.
7. Tighten More and deeper secondary panels.
8. Run the next compact-system consistency pass.
9. Tune heavy-workspace behavior.
10. Finish the next RC-quality usability and truth audit.
