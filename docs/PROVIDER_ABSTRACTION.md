# Flaude Provider Abstraction

## Goals

- Support multiple AI providers without pretending they behave identically.
- Choose model/provider intentionally based on capabilities and budget.
- Keep a single runtime contract for context budgeting, streaming, and usage reconciliation.

## Core Abstraction

Each provider adapter exposes:

- provider id
- model id
- capability set
- context window metadata
- output limits
- tool-call support level
- structured output support
- streaming mode
- token accounting source
- retry and error mapping behavior

## Credential Resolution

The runtime exports a small credential-selection surface so the control plane can choose between workspace-scoped BYOK and environment-managed keys without duplicating provider logic:

- `resolveProviderCredential(providerId, config, { workspaceProviderKey })`
- `isProviderConfigured(providerId, config, { workspaceProviderKey })`
- `getProviderCredentialSummary(providerId, config, { workspaceProviderKey })`
- `getRuntimeMode(config)`
- `getProviderReadiness(providerId, config, { workspaceProviderKey })`
- `getModelCatalog(config, { workspaceProviderKey })`

Selection order:

1. `mock` provider always stays deterministic.
1. Explicit `forceMock` mode disables live calls, but the credential source still reflects whether a workspace or environment key is present.
1. Workspace BYOK wins when supplied.
1. Environment-managed keys are the fallback.
1. Missing keys do not make the provider catalog disappear; they mark the provider as not ready for live traffic and keep the product on a safe non-live path.

Readiness states are exposed separately from raw model metadata so the UI can explain why a provider is disabled instead of silently hiding it. Each provider readiness record includes:

- runtime mode: `mock` or `live`
- credential source: workspace BYOK, environment-managed, mock, or unavailable
- request path: `mock`, `live`, or `disabled`
- reason code and summary for the current state
- booleans for workspace-key presence and environment-key presence

Typical reasons:

- `mock_provider`
- `forced_mock_mode`
- `workspace_key_configured_but_mock_mode`
- `environment_key_configured_but_mock_mode`
- `workspace_byok_ready`
- `environment_ready`
- `missing_credentials`

Operational meaning:

- A provider can be visible in the catalog without being callable.
- `status` and capability metadata tell the client what the model is in principle.
- readiness tells the client whether the current workspace and runtime may actually send live traffic now.
- operator-controlled runtime mode and key presence therefore gate live requests more strongly than model metadata alone.

## Capability Model

```ts
type CapabilityProfile = {
  streaming: boolean;
  toolUse: "native" | "simulated" | "none";
  structuredOutput: boolean;
  imagesIn: boolean;
  imagesOut: boolean;
  maxInputTokens: number;
  maxOutputTokens: number;
};
```

## Context Budgeting

Use:

`usable_context = model_limit - reserved_output - system_prompt_budget - tool_schema_budget - retrieval_budget - safety_margin`

Policies:

- reserve output headroom aggressively
- default safety margin of 10 to 15 percent
- preserve only task-critical context
- summarize stale or oversized logs
- never trust repo state from old memory without revalidation

## Memory Scopes

| Scope | Example Use | TTL |
| --- | --- | --- |
| session | transient turn context | active session |
| task | run/build-specific facts | task lifetime |
| workspace | shared conventions | 7 to 30 days |
| project | project defaults and important files | 7 to 30 days |
| repo | branch-specific symbols and diffs | tied to branch or commit freshness |
| user | preferences, not secrets | long-lived |

## Usage Ledger

- Estimate tokens and cost before submission
- Reconcile settled usage after provider response
- Mark reconciliation status explicitly when provider numbers are delayed or missing
- Deduplicate retries with idempotency keys and provider request ids

## Error Taxonomy

- `provider_unavailable`
- `provider_schema_mismatch`
- `context_overflow`
- `token_estimate_drift`
- `usage_reconciliation_pending`
- `provider_rate_limited`
- `policy_blocked`
- `sandbox_failed`
- `network_unavailable`

## Current Support Matrix

| Provider | Status In Repo | Notes |
| --- | --- | --- |
| `mock` | fully implemented | Default end-to-end path for tests and local verification, including streaming and usage settlement. |
| `openai` | live adapter wired | Visible in catalog, but live traffic is still gated by readiness state, runtime mode, and key presence. |
| `anthropic` | live adapter wired | Visible in catalog, but live traffic is still gated by readiness state, runtime mode, and key presence. |
| `gemini` | live adapter wired | Visible in catalog, but live traffic is still gated by readiness state, runtime mode, and key presence. |

The current repo therefore demonstrates the full product loop with the mock provider while preserving the provider-neutral abstractions, BYOK precedence, and settings surface required for real keyed adapters.

Operational rollout guardrails now match that abstraction:

- `PROVIDER_MODE=live` is only a valid deploy posture when at least one environment-managed provider secret is actually configured.
- the GCP deploy scripts fail closed rather than shipping a "live" runtime with zero live-capable providers.
- the Cloud Run smoke test checks that a live rollout exposes at least one ready non-mock provider instead of only verifying the mock path.
