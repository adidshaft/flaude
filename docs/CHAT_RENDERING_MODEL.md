# Chat Rendering Model

This document defines the truthful rendering rules for chat during the production-push cycle.

## Goals

- keep Chat conversation-first
- make coding-work outputs easier to scan
- preserve compact per-thread controls close to the composer
- avoid claiming backend structure that the transcript does not actually store

## Current Durable Truth

The current durable chat truth is still:

- thread metadata
- thread-local provider/model
- thread-local conversation mode
- plain message records with `role` and `content`
- realtime streaming deltas during message generation
- nearby project and linked CLI context outside the transcript itself

The current durable chat truth is not yet:

- typed assistant work items
- typed file-edit payloads stored inside message records
- backend-owned command cards inside the transcript
- guaranteed diff hunks attached to assistant turns

## Rendering Layers

### Layer 1: Plain Transcript

Every assistant turn must still be renderable as plain conversation text.

This is the fallback and the minimum truthful rendering layer.

### Layer 2: Presentation-Derived Structure

The mobile client may derive structure from assistant text when the content supports it.

Examples:

- headings
- paragraph groups
- bullet lists
- numbered steps
- fenced code blocks
- detected file references

This remains presentation structure, not a claim that the backend emitted typed transcript parts.

### Layer 3: Coding-Work Artifact Summaries

The client may render compact coding-work summaries when the underlying truth is available from:

- the assistant message text itself
- linked project context
- linked terminal/job context
- adjacent workflow state already loaded on the screen

Allowed examples:

- changed or referenced files
- file action summaries such as edited, saved, created, or reviewed, when the assistant content states them clearly
- commands mentioned or run summaries when the nearby linked job/session truth supports them
- build or deploy result summaries when the current linked project/job state supports them
- project or terminal linkage chips when that context is actually selected or linked

Disallowed examples:

- inventing diff previews from file names alone
- implying the backend stored typed tool-call cards when it did not
- showing file ownership outside the active project context
- presenting command results that are not visible in current message or linked job state

## Current Production-Push Gaps

- the current transcript helper can identify prose structure and file references, but it does not yet produce a richer coding-work artifact model
- the active Chat screen already has linked project/job/session truth that is not yet rendered compactly enough inside assistant turns
- current assistant turns are still too dependent on prose-first scanning for `what changed`, `what ran`, and `what should be inspected next`

## Focused Compose Rules

- focused compose is the same thread-local draft, not a second hidden draft
- model, mode, and add-context state stay scoped to the active thread
- closing focused compose must never discard the draft
- focused compose should feel like a promoted writing lane, not a duplicated settings panel

## UI Shape Rules

- keep the first screenful of Chat centered on transcript and compose
- use compact chips, rows, and collapsible artifact sections instead of tall cards
- keep model and mode controls near the composer in both compact and focused compose states
- make coding-work summaries clearly secondary to the main prose, but faster to scan than prose alone

## Failure And Fallback Rules

- if structured derivation fails, fall back to plain text cleanly
- if linked project or terminal context is missing, do not fabricate workflow cards
- if a response is simple prose, keep it simple prose
- if file references are ambiguous, prefer a smaller honest summary over a louder misleading one
