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
- `getModelCatalog(config, { workspaceProviderKey })`

Selection order:

1. `mock` provider always stays deterministic.
1. Explicit `forceMock` mode disables live calls, but the credential source still reflects whether a workspace or environment key is present.
1. Workspace BYOK wins when supplied.
1. Environment-managed keys are the fallback.
1. Missing keys degrade to a safe fallback response instead of throwing.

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
| `openai` | live adapter wired | Uses environment-managed keys or workspace BYOK when supplied; falls back safely when keys are absent. |
| `anthropic` | live adapter wired | Same posture as OpenAI, with streaming text and usage reconciliation. |
| `gemini` | live adapter wired | Same posture as OpenAI, with streaming text and usage reconciliation. |

The current repo therefore demonstrates the full product loop with the mock provider while preserving the provider-neutral abstractions, BYOK precedence, and settings surface required for real keyed adapters.
