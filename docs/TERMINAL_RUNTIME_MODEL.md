# Terminal Runtime Model

## Product Truth

Flaude terminal is a durable command-session runtime.

It is not:

- a PTY
- a shell multiplexer
- a background process manager
- a byte-stream stdin transport

## Backing Objects

- terminal session
- job-backed command execution
- event-backed replay
- optional remote-execution journal

## Current Runtime Truth

- one active command per terminal session is enforced before acceptance
- command replay is durable through stored events, not terminal scrollback emulation
- cancel is job-backed and best-effort within the active executor model
- post-spawn input is line-based only and only exists on the remote-service plus local-executor path
- managed isolated sandboxes remain non-PTY and do not support post-spawn input
- there is no persistent cwd or environment continuity between commands

## Closure Priorities

- make state transitions easier to reason about:
  - `queued`
  - `running`
  - `awaiting_input`
  - `canceling`
  - terminal states
- harden remote-execution journal persistence across restart/reclaim paths
- prove duplicate-submit, reconnect, and cancel races with tests
- enrich event payloads so operators and clients can attribute output and recovery decisions more cleanly

## Truth Requirements

- the app must keep advertising “persistent session” and “reconnect-safe replay”
- the app must not imply PTY, interactive shell prompt state, or durable stdin
- line input must stay explicitly labeled as limited capability
