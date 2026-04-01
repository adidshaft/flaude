# Execution Truth Model

## Allowed Runtime Labels

- `local fallback`
- `remote service`
- `isolated sandbox`
- `line input supported`
- `stdin unsupported`
- `allowlisted egress available`
- `allowlisted egress unavailable`

## Required Distinctions

The backend and UI must distinguish:

- adapter path
- executor path
- egress-policy shape
- actual egress enforcement capability
- whether post-spawn input is supported

## Current Repo Truth

### `local_process` adapter

Defined in `packages/execution/src/index.ts`.

- executes commands through local child processes
- materializes project files into a per-job workspace
- enforces command policy in-app through `packages/security/src/index.ts`
- does **not** provide OS- or microVM-level outbound isolation guarantees

### `managed_vendor` adapter with `executorKind=local_process`

Defined by the remote service path in `packages/execution/src/index.ts` and `apps/sandbox/src/service.ts`.

- adds request signing, remote acceptance, durable journal state, replay, and cancel/input endpoints
- still executes through a local child-process executor inside the sandbox service
- supports line-based post-spawn input
- is **not** equivalent to managed isolated sandboxing

### `managed_vendor` adapter with `executorKind=managed_vendor`

Defined in `apps/sandbox/src/service.ts` using Vercel Sandbox credentials.

- uses a real managed sandbox executor
- supports stronger isolation language
- can truthfully expose allowlisted egress only when configured and enforced on that path
- remains non-PTY and does not support post-spawn stdin

## Forbidden Claims

Do not claim any of these unless the active executor actually supports them:

- unrestricted shell
- PTY
- durable mutable cwd across commands
- safe package install on the local fallback path
- deny-all or allowlist egress as an enforcement guarantee on the local-process path
- isolated sandbox when the executor is still local-process

## Closure Direction

- reduce ambiguous local-process capability
- fail closed when a request needs stronger isolation than the active executor provides
- keep adapter/executor truth visible in health and operator surfaces
- add adversarial tests for interpreter escapes, blocked commands, and unsafe capability fallback
