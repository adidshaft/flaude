# Project Working Directory Model

This document defines the truthful project-root and working-directory behavior for the current mobile production-push cycle.

## Goal

Help users understand where work lives in a project without implying shell behavior the backend does not maintain.

## Durable Truth

The product can truthfully preserve and show:

- selected project
- project file list
- selected file path
- recent file paths
- local unsaved file draft content on this device
- project-linked chat and CLI entry points
- project-linked build and deploy posture

The product cannot yet truthfully claim:

- a mutable persistent shell cwd that survives `cd`
- shell environment continuity between commands
- a terminal tab that always reopens inside the last navigated folder

## Working-Directory Vocabulary

### Project Root

`Project root` means the durable top of the selected project file set.

It is the right anchor for:

- project detail
- project-scoped chat
- project-scoped CLI launches
- build and deploy posture

### Selected File Directory

`Selected file directory` means the parent directory of the file currently open in project detail.

It helps users reason about:

- where the current file sits relative to project root
- what nearby files are likely relevant
- what terminal or chat request should conceptually focus on next

### Command Focus

`Command focus` is the truthful approximation for terminal work.

It means:

- the project or selected file directory the next command should conceptually target
- not a hidden mutable shell cwd restored across commands

## UI Rules

- project detail should keep project root visible near the top of the screen
- the selected file path should be root-relative
- file metadata should surface file name, directory, extension, and line count compactly
- recent files and quick access should reinforce root-relative structure
- chat and CLI jumps from project detail should preserve the same selected project context
- the current file and next-action context should appear before deeper file lists whenever possible

## Copy Guardrails

Preferred language:

- `project root`
- `root-relative path`
- `selected file directory`
- `command focus`
- `project-scoped terminal work`

Avoid unless backend support changes:

- `current working directory` without qualification
- `resume shell path`
- `persistent cwd`
- `terminal remembers your last directory`
