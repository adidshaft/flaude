# ADR-003: Provider Abstraction And Capability Discovery

## Status

Accepted

## Decision

Provider support is implemented through capability-aware adapters instead of direct model-string branching.

## Rationale

OpenAI, Anthropic, Gemini, and other providers differ on tool calling, streaming, limits, usage reporting, and failure modes. The product needs explicit normalization, not false equivalence.
