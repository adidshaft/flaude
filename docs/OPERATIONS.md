# Flaude Operations

## Operational Priorities

- Preserve budget integrity
- Contain abusive workloads fast
- Keep logs and events traceable without leaking secrets
- Make failures diagnosable by request, job, workspace, and provider

## Required Signals

- request id, stream id, run id, workspace id, device id
- job queue depth and retry counts
- token estimate vs settled delta
- policy-block counts
- sandbox timeout and kill counts
- notification delivery failures
- execution manifest path and artifact manifest path
- workspace cleanup failures and retained run roots

## Core Runbooks

### Provider Outage

1. Mark provider degraded.
2. Disable high-cost models if necessary.
3. Surface precise error state in app.
4. Reconcile pending usage when provider recovers.

### Sandbox Incident

1. Stop new execution jobs.
2. Cancel or quarantine active runs.
3. Rotate any execution-scoped credentials.
4. Review risk events, run manifests, and artifacts for leakage.
5. Verify that ephemeral workspaces were removed and that only signed-off artifacts remain.

### Billing Anomaly

1. Freeze workspace spend escalation.
2. Inspect ledger for duplicate settlement.
3. Compare provider request ids to internal jobs.
4. Restore service only after reconciliation.

### Abuse Spike

1. Raise stricter rate limits.
2. Suspend offending tenants or device clusters.
3. Trigger kill switch for specific job classes if needed.
4. Preserve audit trail and operator notes.

### Launch Readiness Drill

1. Run the API integration suite and confirm step-up, suspend, notification, idempotency, and artifact-access coverage passes.
2. Verify workspace suspension blocks the dashboard, deploys, and provider-key operations.
3. Confirm notification-device registration, revocation, and deep-link routing still behave correctly after auth refresh or app reinstall.
4. Confirm no test or operator logs contain raw provider secrets or raw push tokens.
5. Review the current release constraints before any store submission or billing change.

## Retention Notes

- Keep audit events longer than logs.
- Truncate or summarize oversized run output.
- Apply TTLs to previews and artifacts by default.

## Verification Evidence

- The launch-readiness integration coverage lives in `apps/api/src/server.test.ts` and `apps/api/src/server.launch.test.ts`.
- Shared API test setup lives in `apps/api/src/test-helpers.ts`.
- Mobile notification routing and registration helpers live in `apps/mobile/src/lib/notifications.ts`, `apps/mobile/src/lib/notification-device.ts`, and their tests.
- Treat these tests as the minimum evidence set before shipping a new control-plane change.
