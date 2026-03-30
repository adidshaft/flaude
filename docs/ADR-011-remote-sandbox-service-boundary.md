# ADR-011: Remote Sandbox Service Boundary

## Status

Accepted

## Context

Flaude already had an execution adapter boundary, but `managed_vendor` was previously only a label unless a concrete adapter was injected. That left a launch-risky gap: the control plane could claim a remote execution posture without a separate service boundary actually existing.

## Decision

Introduce `apps/sandbox` as a dedicated execution service.

- The worker signs requests to the sandbox service with an HMAC shared secret, timestamp, and nonce.
- The sandbox service verifies the signature and blocks replay before materializing the run.
- The worker polls remote execution state and log cursors instead of executing untrusted commands inline.
- The runtime reports `adapterKind`, `executorKind`, `allowlistEgressSupported`, and `remoteServiceConfigured` separately so the UI and operators do not collapse “remote service” into “fully isolated executor.”
- Any adapter mismatch or missing remote configuration fails closed.

## Consequences

Positive:

- Real control-plane to execution-plane separation now exists for command runs.
- Replay resistance and signed internal handoff are explicit.
- Deployment and health posture now model API, worker, and sandbox as separate services.

Negative:

- The sandbox service still uses a restricted local-process executor internally, so this is not yet a full microVM-grade isolation story.
- Build and deploy jobs still rely on existing worker-side artifact flows rather than the new sandbox service.
- Shared-secret distribution adds another secret-management requirement in production.

## Follow-up

- Replace the sandbox service executor with a managed vendor or microVM backend.
- Add enforceable allowlist egress before enabling non-default network policies.
- Extend the separate service boundary to additional execution-heavy job classes if launch risk warrants it.
