# Terminal Protocol

This document defines the truthful terminal contract for Flaude.

## Product Truth

Flaude terminal is a durable command-session workbench.

It is not:

- a PTY
- a full remote shell
- a background process host
- a general stdin-driven terminal multiplexer

## First-Class Objects

### Terminal session

Stored fields:

- `id`
- `workspaceId`
- `projectId`
- `title`
- `status`
- `createdAt`
- `updatedAt`
- `lastCommandAt`
- `currentJobId`

### Command execution

Each command submitted to a terminal session becomes a job-backed execution.

Current guardrails:

- one active command per terminal session
- durable session reservation before command acceptance
- route-level idempotency on command submission
- durable event replay for output and completion

## API Surface

Current routes:

- `GET /v1/terminal/sessions`
- `POST /v1/terminal/sessions`
- `GET /v1/terminal/sessions/:id`
- `PATCH /v1/terminal/sessions/:id`
- `POST /v1/terminal/sessions/:id/archive`
- `POST /v1/terminal/sessions/:id/commands`
- `GET /v1/terminal/sessions/:id/events`
- `POST /v1/jobs/:id/input`

## Event Types

Current terminal-specific events:

- `terminal.session_created`
- `terminal.session_updated`
- `terminal.command_accepted`
- `terminal.output`
- `terminal.command_finished`
- `terminal.cancel_requested`
- `terminal.input_sent`

## Replay Rules

- server-side event history is authoritative
- reconnect should resume from event cursor and session detail
- duplicate command retries must resolve through idempotency before a second command is created
- truly concurrent non-idempotent command submits to one tab must resolve to one accepted command and one `terminal_session_busy` rejection
- archived sessions cannot accept new commands

## Capability Labels

The UI should expose these labels explicitly:

- `Persistent session`
- `Reconnect-safe replay`
- `Multiple tabs`
- `One active command per tab`
- `Line input on supported tabs` when the active executor is remote-service plus local executor
- `stdin unsupported` everywhere else
- `Interactive prompts limited`
- `Networked commands blocked unless the active executor explicitly supports allowlisted egress`

## Interrupt And Cancel Truth

- cancel is job-backed, not PTY-signal backed
- cancel should be presented as best-effort command interruption within the current executor model
- the UI must not imply terminal-grade signal delivery guarantees

## Current Architectural Limits

- `currentJobId` is the authoritative active-command pointer for a terminal tab
- session reservation happens durably before a command is accepted
- post-spawn input is line-based only, gated behind `POST /v1/jobs/:id/input`, and available only on the remote-service local-executor path
- there is still no byte-stream stdin, shell prompt state, or persistent cwd/env continuity between commands
- replay is event-backed, not byte-perfect PTY scrollback

## What Counts As Done For Closure

- terminal capabilities are visible in product copy
- reconnect and replay semantics are documented and tested
- duplicate submit behavior is proven by tests
- users are not led to expect PTY or stdin support that does not exist
