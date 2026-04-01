# Sandbox Truth Model

This document defines the language Flaude is allowed to use about execution isolation.

## Terms

### Local fallback runner

Commands execute through the local-process executor.

Properties:

- command policy is enforced in-app
- filesystem scope is bounded to the materialized workspace
- outbound-network blocking is not enforced at an OS or microVM boundary

### Remote execution service

Commands are submitted through the sandbox service boundary, but the executor may still be local-process.

Properties:

- request signing and service separation exist
- replay and cancellation state can be durable across service restarts
- this is not equivalent to managed microVM isolation if `executorKind=local_process`

### Managed isolated sandbox

Commands execute through a managed executor with real isolation controls.

Properties:

- strong isolation language is allowed only here
- egress allowlist language is allowed only when the executor actually enforces it
- the current repo path uses Vercel Sandbox for this mode when explicit credentials are configured

## Current Repo Truth

As audited in the current closure pass:

- local-process execution still exists and remains the default safe assumption
- the remote sandbox service can run with either `executorKind=local_process` or `executorKind=managed_vendor`
- the managed-executor path is real, but it is credential-gated and fails closed if the required Vercel Sandbox configuration is missing
- line-based post-spawn input exists only on the remote-service local-process path; the managed-isolated path remains non-PTY and non-stdin

## Forbidden Claims

The app and docs must not claim any of these unless backed by the active executor:

- `fully isolated sandbox`
- `deny all egress` as an enforcement guarantee
- `remote sandbox` when the executor is still local-process and the user is not also told that fact
- `safe package install` when the current executor cannot enforce the needed isolation and network policy

## Required Claims

The app and docs should distinguish:

- adapter boundary
- remote service boundary
- executor boundary
- egress-policy support

In practice that means the UI should be able to tell the user whether execution is:

- local fallback
- remote service with local executor
- true isolated executor

## Closure Direction

This limitation closes by narrowing and gating, not by marketing around it.

Priority actions:

- reduce the local-process executable surface
- block interpreter and shell paths that contradict the claimed safety posture
- reserve stronger language for the executor modes that actually deserve it

Current narrowed state:

- the local-process executor path blocks `node`, `python`, `python3`, `sh`, `npm`, and `pnpm`
- read-only inspection commands remain available
- `git` is limited to read-only subcommands on the local-process executor path
- managed-isolated execution is available only when the sandbox service is explicitly configured with Vercel Sandbox credentials
