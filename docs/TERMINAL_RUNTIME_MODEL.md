# Terminal Runtime Model

## Current Truth

Flaude terminal is a durable command workbench, not a PTY shell.

The current model is implemented across:

- `apps/api/src/server.ts`
- `packages/db/src/index.ts`
- `packages/orchestrator/src/index.ts`
- `packages/execution/src/index.ts`
- `apps/sandbox/src/service.ts`

## Session Contract

### Real today

- each terminal tab has a durable `terminal_session`
- one active command is allowed per terminal session
- command submission is idempotent per session route
- replay uses stored events and job history
- cancel is supported for sandbox command jobs

### Not real today

- PTY semantics
- persistent shell prompt continuity
- arbitrary stdin streaming
- byte-level interactive control
- durable mutable cwd across commands

## Input Model

| Path | Input support | Truth |
| --- | --- | --- |
| direct local-process execution | no post-spawn input | blocked |
| managed vendor plus local executor | line input only | supported on active running jobs |
| managed vendor plus managed executor | no post-spawn input | blocked |

The API truth for this lives in:

- `apps/api/src/server.ts` job input route
- `apps/sandbox/src/service.ts` `postSpawnInputSupported`

## Lifecycle Model

### Session

- `idle`
- `running`
- `archived`

### Job

- `queued`
- `running`
- `canceling`
- `awaiting_input`
- terminal states: `succeeded`, `failed`, `canceled`, `timed_out`, `blocked_by_policy`

## Durability and Recovery

### Strong already

- session reservation prevents overlapping commands in one tab
- terminal-session release now checks that the finishing job still owns the tab before clearing it
- remote execution journal is persisted back into job payload
- expired leased remote jobs can be reclaimed
- sandbox service persists execution state and converts restart loss into terminal failure
- realtime subscriptions now authorize the requested entity before replaying events
- websocket replay can resume from a cursor and subscriptions are bounded per socket to reduce reconnect-fanout abuse
- command streaming now suppresses excess event fan-out after the safety threshold instead of emitting unbounded line events into the terminal timeline

### Still narrow

- replay correctness depends on event ordering staying intact under write races
- cancel state spans API, DB, worker, and sandbox service with multiple handoff points
- realtime delivery is still poll-backed, not a stronger push broker
- reconnect and stale-session recovery are covered by targeted tests, not full storm-style stress coverage
- output suppression protects session durability, but it does not replace a richer summarized operator view for very noisy jobs

## Hardening Targets

1. tighten event ordering and duplicate-submit semantics under reconnect pressure
2. make status transitions less ambiguous between session state and job state
3. improve operator visibility for cancel, replay cursor, and resume decisions
4. keep every terminal-facing claim scoped to non-PTY behavior
