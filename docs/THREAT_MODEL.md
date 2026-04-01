# Flaude Threat Model

## Protected Assets

- User and workspace secrets
- Provider API keys and token budgets
- Workspace files, artifacts, and previews
- Chat content and prompts
- Usage ledger accuracy
- Build and deploy credentials
- Audit trails and operator controls

## Threat Actors

- Malicious end users attempting abusive compute or token drain
- External attackers using replay, credential stuffing, or automation
- Compromised prompts, repos, artifacts, or websites
- Insider/operator misuse
- Misbehaving providers, queues, or sandbox vendors

## Trust Boundaries

- Mobile app to API
- API to storage and queue
- API to provider adapters
- API to execution worker
- Worker to sandbox service
- Sandbox service to executor
- Preview/artifact delivery back to users

## Primary Threats And Mitigations

| Threat | Control |
| --- | --- |
| Replay of job submissions | Idempotency keys, request hashes, mutation dedupe table |
| Token drain via retry storms | Pre-enqueue budget checks, lease-based retries, hard daily caps |
| Prompt or tool injection | Treat prompts, files, logs, and tool outputs as hostile; sanitize and scope tools |
| Secret exfiltration through logs | Redaction filters before persistence or broadcast |
| Sandboxed abuse for malware/scanning | Policy-driven command allowlists, network deny by default, resource caps |
| Worker-to-sandbox replay or spoofing | HMAC-signed requests, timestamp windows, nonce replay blocking, internal-only ingress |
| Notification spoofing or false success claims | Treat push payloads and provider receipts as untrusted until durable receipt state is stored; never equate send acceptance with delivery |
| Cross-tenant artifact leakage | Workspace-scoped prefixes, signed URLs, isolated writable volumes |
| Operator misuse | Step-up auth, audit logs, role checks, least privilege |
| Billing ambiguity | Two-phase ledger with settlement reconciliation |
| Session hijack | Short-lived access tokens, rotating refresh tokens, session family revocation |
| Store policy mismatch | Launch constraints, capability gating, billing outside app for MVP |
| Sandbox adapter confusion or policy drift | Explicit adapter kind and execution policy on each run; fail closed when allowlist egress cannot be enforced |

## Abuse Prevention Requirements

- Quotas by user, device, IP, workspace, provider key, concurrency, storage, and spend
- Risk scoring for burst usage, retry storms, fan-out, log floods, and abnormal burn
- Kill switch, tenant suspension, and operator review queue
- Step-up auth for sensitive actions
- Explicit policy blocks for destructive and expensive actions

## Residual High Risks

- Local development process sandbox cannot fully replicate production-grade egress isolation.
- Push receipts can lag, arrive out of order, or fail transiently, so user-visible delivery success remains dependent on durable receipt reconciliation.
- App-store review outcomes remain uncertain for cloud execution products.
- Provider accounting mismatches can create user-facing reconciliation lag.
- Preview content can still be hostile even after basic redaction and scanning.
- The sandbox service improves trust-boundary separation and can now run a managed-isolated executor when explicitly configured, but the default safe assumption is still the restricted local-process executor and outbound isolation is not universal across environments.
- A worker routed through the VPC connector with `all-traffic` egress still needs Cloud NAT or an equivalent outbound control path before live provider traffic is considered production-ready.
