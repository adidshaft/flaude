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
4. Review risk events and artifacts for leakage.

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

## Retention Notes

- Keep audit events longer than logs.
- Truncate or summarize oversized run output.
- Apply TTLs to previews and artifacts by default.
