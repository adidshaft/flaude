# Execution Truth Model

## Purpose

This document defines what execution guarantees Flaude can truthfully claim today.

It must match the actual adapter and executor behavior in:

- `packages/security/src/index.ts`
- `packages/execution/src/index.ts`
- `apps/sandbox/src/service.ts`
- `apps/api/src/config.ts`
- `apps/worker/src/index.ts`

## Runtime Matrix

| Adapter | Executor | Current truth | User-facing posture |
| --- | --- | --- | --- |
| `local_process` | `local_process` | command runs as a local child process in an ephemeral workspace with app-level policy gates only | `Local fallback runner` |
| `managed_vendor` | `local_process` | command is brokered through a remote execution service, but the actual executor is still a local child process | `Remote execution service with local executor` |
| `managed_vendor` | `managed_vendor` | command runs through the managed sandbox path in `apps/sandbox/src/service.ts` using Vercel Sandbox and explicit credentials | `Managed isolated sandbox` |

## Current Enforcement

### What is enforced well

- deny-first command classification in `classifyCommand`
- explicit blocking of interpreters on the local path
- explicit blocking of package managers unless the runtime is both isolated and allowlist-capable
- explicit path escape rejection for project files and command args
- allowlist egress rejection on any local executor in `normalizeExecutionPolicy`
- fail-closed managed adapter selection when service config is missing
- signed remote sandbox requests and nonce replay protection
- sandbox-service-side policy revalidation before execution starts

### What is still only partially enforced

- egress claims are only as strong as the active executor
- a remote service boundary is not equivalent to strong isolation when the executor is still `local_process`
- local child-process execution still inherits host `PATH`
- there is no filesystem jail beyond ephemeral workspace materialization and path guards

## Hard Truths

### Safe default assumption

The safe default assumption remains:

- local-process execution
- deny-all policy metadata
- blocked interpreters/package managers/network tools on the local path

Unless health/config confirm otherwise, no screen or doc should imply managed isolation.

### What must never be claimed

- unrestricted shell execution
- strong sandboxing on the local path
- enforced allowlist egress on the local adapter
- broad interpreter/package-manager support without the managed isolated executor and explicit allowlist policy

## Open Hardening Targets

1. make adapter/executor posture easier to consume in runtime payloads, not only health/docs
2. reduce host-environment leakage on the local runner
3. harden deny-by-default behavior for shell-wrapper style command paths
4. make operator-visible policy decisions reconstructable from logs and events
