# Product Surface Model

This document describes the current mobile product surfaces and the contract each one is meant to uphold.

## Sign-in

Job:

- get an invited user into the workspace quickly and truthfully

Current state:

- the visible UI is email/password only
- legal links are present
- invite-only framing is present

Keep:

- compact layout
- legal links
- invited-beta copy

Simplify or remove:

- stale provider-auth assumptions in docs and helper text
- extra debug-facing connection noise

## Home

Job:

- summarize the current workspace and show the best next action

Current state:

- strong context card and resume actions
- access-state banners are present
- home now behaves like a control surface instead of an empty dashboard

Keep:

- workspace context
- blocked/restricted visibility
- quick resume actions

Simplify or remove:

- cards that duplicate state without improving action choice

## Chat

Job:

- provide the primary mobile AI collaboration surface

Current state:

- thread-local provider/model choice
- `Planning / Fast`
- focused compose
- linked CLI truth
- provider disclosure gating for the first live provider-backed send

Keep:

- thread-local controls
- disclosure gating
- linked-context truth

Simplify or remove:

- environment chrome that competes with the transcript
- repeated helper copy that says the same thing in several places

## CLI

Job:

- expose durable command sessions without pretending to be a full shell

Current state:

- durable sessions
- open/resume/archive behavior
- explicit non-PTY posture

Keep:

- session continuity
- constrained capability labels

Simplify or remove:

- shell-like language that suggests a full interactive terminal

## Projects / File Directory / Project Root

Job:

- keep project scope, files, preview posture, and build/deploy history anchored to the right project

Current state:

- project-root language is visible
- file browsing is lazy and scoped
- preview and artifact history stay attached to the project record

Keep:

- project-root truth
- recent path restoration
- preview/build/deploy history

Simplify or remove:

- repeated helper text
- any language that implies mobile-app build/deploy support

## Usage

Job:

- show settled versus pending usage and billing posture

Current state:

- settled and pending values are separated
- thresholds are visible
- billing posture remains operator-managed

Keep:

- settled-versus-pending split
- operator-managed posture

Simplify or remove:

- internal accounting detail that does not help the beta user
- any implication of in-app checkout

## More

Job:

- hold support, account, release posture, provider readiness, and deletion access

Current state:

- support is visible
- legal links are visible
- delete-account flow is present
- account posture is surfaced without social-login affordances
- operator controls are surfaced

Keep:

- support and deletion entry points
- legal links
- release posture copy

Simplify or remove:

- operator-heavy sections that read like internal control-plane plumbing

## Cross-Surface Navigation And Restoration

Job:

- keep workspace, project, thread, and terminal state stable when the user moves around or resumes later

Current state:

- restoration is durable across the shell
- chat, projects, and CLI share the same visible context vocabulary

Keep:

- deterministic restore helpers
- visible current context

Simplify or remove:

- ambiguous route fallback behavior
- any hidden context swap that makes the wrong surface feel authoritative
