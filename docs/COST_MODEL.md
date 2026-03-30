# Flaude Cost Model

## Cost Categories

- Provider tokens
- Sandbox compute minutes
- Artifact and preview storage
- Log and trace ingestion
- Push notifications and ancillary services
- Control-plane runtime, Cloud Run, and managed database overhead

## Cost Control Posture

- Daily user and workspace spend caps
- Soft warnings at 50%, 80%, and 95%
- Hard stops at limit breach
- Preflight estimates for long context, builds, and deploys
- Separate attribution for chat, sandbox, build, deploy, and storage
- Reconciliation metadata for provider request ids, estimate confidence, and settlement source

## Assumptions

### Beta

- 20 to 50 users
- 2 to 5 chat turns per active user per day
- 1 to 2 execution jobs per active user per week
- Short-lived previews and low artifact retention

### 1k DAU

- 150 to 250 daily active users
- 8 to 15 chat turns per active user per day
- 0.5 to 1 run per active user per day
- Aggressive context compaction and low default model ceilings

### 10k DAU

- Most users remain chat-light
- Expensive builds and long-context models stay approval-gated
- Heavy users require budget-backed plans or BYOK

## Scenario Summary

| Scenario | Main Driver | Operational Guardrail |
| --- | --- | --- |
| Beta | Provider tokens | Hard per-user caps and auditable estimates |
| 1k DAU | Tokens plus sandbox minutes | Workspace budgets and provider/model defaults |
| 10k DAU | Sandbox fan-out and observability volume | Gated builds, stricter retention, vendor discounts |

## Baseline Platform Overhead

The production MVP should assume a small fixed layer of infrastructure spend even before user usage ramps:

- Cloud Run API service
- Cloud Run worker service with minimum instances
- Cloud SQL for PostgreSQL or equivalent managed Postgres
- GCS or equivalent object storage for artifacts
- Secret Manager or equivalent for provider keys and runtime secrets

This overhead is intentionally modest for beta, but it is not zero. The budget model should therefore treat platform spend separately from user-driven token and sandbox burn.

## Open Risks

- Provider pricing and token accounting drift change over time.
- Build/deploy costs become dominant if framework-heavy usage grows.
- Observability costs can spike if verbose logs are retained too long.

## Recommendation

Keep the initial public beta as:

- Low daily limits
- Workspace-level hard stops
- Static preview-first deployment support
- Platform-managed credits only for capped cohorts
- BYOK available for advanced users who want higher ceilings
