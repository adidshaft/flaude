# UX Backlog

## Ranked Usability Issues

| Rank | Problem | User impact | Complexity |
| --- | --- | --- | --- |
| 1 | Top-level tabs still expose six primary destinations instead of `Home / Chat / CLI / More` | high | medium |
| 2 | Home does not yet summarize last-24-hour work, failures, blocked items, and active sessions densely enough | high | medium |
| 3 | Chat thread switching is not yet project-centric or collapsible | high | medium |
| 4 | Chat quick jumps to CLI and deployments are weaker than the requested mobile workflow | high | medium |
| 5 | CLI still reads partly like session management instead of an input/output-first workbench | high | medium |
| 6 | More is still lane-list driven instead of a quick secondary action hub | high | medium |
| 7 | Projects and deployments still feel stranded from the main Chat workflow | high | medium |
| 8 | Build/deploy status is visible, but not surfaced cleanly enough on Home | medium | medium |
| 9 | Last-24-hour completed work is not obvious at app open | medium | low |
| 10 | Active chats and active terminals are present in data but under-expressed in the first screenful | medium | low |
| 11 | Collapse state does not yet persist for project-grouped chat navigation | medium | low |
| 12 | CLI status labels are accurate but still not compact enough for heavy multi-session use | medium | medium |
| 13 | More mixes account, device, provider, workspace, and security depth into one entry vocabulary | medium | medium |
| 14 | Home copy still says `runs` in a few places even though the visible workbench is moving toward `CLI` | low | low |
| 15 | Secondary routes are truthful, but their relationship to the four-tab shell is not explicit enough in docs | low | low |

## Top IA Mismatches

| Rank | Current mismatch | Desired correction |
| --- | --- | --- |
| 1 | Visible IA still includes `Projects` and `Usage` as permanent tabs | move both to secondary routes and quick actions |
| 2 | Visible third tab is `Terminal` rather than `CLI` | relabel visible shell to `CLI` |
| 3 | More still acts like a grouped control screen, not a quick secondary hub | surface `Usage`, `Account`, and `Control Center` as quick actions |
| 4 | Chat switching is thread-first | make it project-first with collapsible thread groups |
| 5 | Deployments are reachable, but not woven into Chat and Home | add deployment jumps in Chat quick actions and Home summaries |
| 6 | Home is calm but too light | make it the default operational snapshot |
| 7 | CLI and Chat are linked in data, but not tightly enough in navigation | add direct linked-session jumps |
| 8 | Legacy route support exists, but the route story is not explicit in the new IA docs | document visible-vs-supported route ownership |
| 9 | Projects remain a full internal surface without a clear secondary-entry strategy | retain as deep-linked secondary route |
| 10 | Usage remains a full internal surface without a clear More-menu story | route it through More quick actions and Home summary cards |

## Phase 30-40 Delivery Order

1. Four-tab visible shell and route-map tests
2. Home summary density and collapsible sections
3. Chat project/thread grouping and quick jumps
4. CLI relabel and I/O-first presentation
5. More quick-action hub
6. Persistence and recovery polish
