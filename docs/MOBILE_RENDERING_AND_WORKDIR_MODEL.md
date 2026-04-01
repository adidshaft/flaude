# Mobile Rendering And Workdir Model

This document defines the truthful mobile behavior for chat rendering, project scope, and terminal scope.

## Why This Exists

Flaude already has durable chat, project, and terminal records, but the mobile UI can still become misleading if it compresses those into a fake desktop-shell mental model.

The goal of this model is to keep three ideas separate:

- durable context the backend actually owns
- compact mobile presentation the client derives from that context
- unsupported desktop assumptions the product must not imply

## Durable Context Objects

The current mobile shell can truthfully preserve and restore:

- workspace
- project
- chat thread
- terminal session/tab
- active job
- selected file path inside project detail
- local unsaved file draft content on this device

The current mobile shell does not preserve and restore:

- persistent shell cwd across terminal commands
- persistent shell environment mutation across terminal commands
- PTY prompt state
- byte-stream stdin continuity
- hidden structured assistant tool payloads

## Chat Rendering Model

### Source Of Truth

The durable chat source of truth is:

- saved message records with plain `role` + `content`
- realtime `chat.delta` events during streaming
- durable refresh through `GET /v1/chat/sessions/:id`

### Rendering Rule

The client may render assistant content in a more structured way, but only by deriving structure from the assistant's plain text content.

That means:

- summaries, file mentions, command mentions, and next steps can be grouped visually
- markdown-like bullets, headings, and fenced code blocks can be recognized client-side
- no UI may imply that the backend stored richer typed assistant parts unless that schema actually exists

### Truth Boundary

If a response looks structured on mobile, that is presentation structure, not a claim that the backend emitted first-class tool cards or typed execution artifacts for the chat transcript.

## Project Scope And Project Root

### Project Root

`Project root` is a truthful mobile shorthand for:

- the top of the durable file list for a selected project
- the base scope used by project detail, chat project selection, and terminal project targeting

It is not a claim that the mobile client or terminal has restored a hidden filesystem cwd object.

### File Context

Project detail may show:

- selected file path
- parent directory of that file
- recent file paths
- unsaved local draft state

Those are truthful because they come from durable project files plus local mobile draft storage.

## Terminal Scope And Working Directory

### What Exists Today

Terminal tabs are durable session records with:

- optional project scope
- title
- status
- active job pointer
- replayable event history

Commands are sent with a project target and reopen against the same terminal session record.

### What Does Not Exist Today

The product does not currently provide:

- a durable cwd that changes after `cd`
- shell-session environment continuity between commands
- desktop-terminal prompt semantics

### UI Copy Rule

When the UI references a working directory, it must mean one of these explicit scopes:

- `Project root`
- selected file directory
- project-targeted command scope

It must not imply:

- shell state continuity
- general cwd restore across commands

## Cross-Surface Continuity Rule

Transitions between Chat, Project detail, Home, and CLI should preserve the nearest truthful durable context:

- Chat -> CLI should carry terminal session id when one is known
- Chat -> Project detail should carry project id
- Project detail -> CLI should carry project id or job id
- Home and notifications should prefer canonical deep links with durable ids

When context is missing, the app should fall back to the durable overview payload rather than inventing a remembered local shell state.

## Product Language Guardrails

Preferred language:

- `project root`
- `project scope`
- `selected file directory`
- `terminal tab`
- `durable session`
- `read-only replay`

Avoid unless fully implemented:

- `current working directory` without qualification
- `shell session`
- `resume exactly where you left off` for terminal semantics
- `structured tool result` for assistant messages unless the backend stores typed parts
