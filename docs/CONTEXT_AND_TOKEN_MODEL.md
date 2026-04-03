# Context And Token Model

Status date: 2026-04-02.

## Goal

Flaude treats context as a scarce workspace resource. The product should preserve the user’s active intent and nearby work state without resending full transcripts, repeating static workspace facts, or implying perfect memory continuity that the backend does not actually keep.

## Current Strategy

### Chat

- keep a recent message window based on conversation mode:
  - `Fast`: 8 recent messages
  - `Planning`: 14 recent messages
- fetch a small lookback beyond that window:
  - `Fast`: 4 older messages
  - `Planning`: 6 older messages
- compact the older portion into a deterministic summary using the most recent omitted turns instead of a bare count-only placeholder
- avoid a separate full-history count query on the hot send path

### Workspace And Project Context

- send workspace name and selected project name when available
- keep project/file/build/deploy state visible in-product, but do not automatically dump broad project metadata into every chat request
- let the user add explicit snippets for mentions and workflows rather than silently attaching everything
- when navigation or restore surfaces disagree about project or thread identity, prefer the current validated selection over stale locally remembered context

### CLI Context

- linked terminal context is visible and user-directed
- Chat may reference linked CLI state, but Flaude does not imply hidden PTY state, prompt state, or full terminal memory

## What Is Persisted

- thread provider/model/mode selection
- thread messages
- workspace/project/thread/terminal selections in mobile state
- terminal session records and command/job history

## What Is Summarized

- older chat turns just outside the active prompt window
- usage and settlement posture for display
- job and workflow state for mobile-safe insertion or rendering

## What Is Re-Fetched

- current workspace overview
- provider catalog and readiness
- active job and terminal state
- usage, project detail, and file content as needed
- route-driven project, thread, and terminal detail when a restored id may be stale

## What Should Not Be Resent In Full

- the full transcript on every chat turn
- broad workspace metadata that does not change the answer
- repeated project/file lists when only the selected project matters
- hidden runtime or terminal state the backend does not truly maintain

## Trust Rules

- never silently drop the selected project, thread, or linked-session truth
- never claim richer continuity than the stored state actually supports
- if context is compacted, keep that explicit in the runtime prompt model
- if a capability is gated, keep the user-visible posture narrower than the backend’s best-case internal path
- if restored context is stale, discard it explicitly and recover to the nearest truthful surface instead of quietly reusing the wrong attachment
