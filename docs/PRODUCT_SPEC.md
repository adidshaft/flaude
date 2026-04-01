# Flaude Product Spec

## Mission

Build a mobile-first AI workspace where a user can choose models and providers intentionally, collaborate with AI from a phone, run cloud-side terminal commands, preview website projects, and stay inside explicit usage, cost, and safety limits.

## Product Positioning

Flaude is a cloud execution workspace operated from a phone. It is not a remote desktop, unrestricted cloud PC, or on-device coding environment. The UX should feel close to a modern coding assistant workflow, but optimized for interruption, reconnect, and one-handed control.

## Primary Users

- Solo builders who want to code from a phone.
- Founders/operators who need lightweight project control while away from a laptop.
- Teams that need a managed mobile control surface for AI-assisted tasks and constrained cloud-side project actions.

## MVP Goals

- Let a user choose provider and model per chat or task.
- Stream chat output, logs, run state, and usage updates live.
- Keep execution cloud-side and never on-device, while labeling the actual executor posture truthfully.
- Provide durable job history and reconnect-safe state after backgrounding or app kill.
- Enforce hard spend limits, daily token caps, policy blocks, and approval flows.
- Expose costs, quotas, and safety restrictions clearly rather than hiding them.
- Surface job inspection, job cancel, workspace admin review, and notification-device management from the phone.

## Non-Goals

- Generic remote desktop or unrestricted cloud shell.
- Unlimited networking or unrestricted compute.
- Fully symmetric provider support at launch.
- Hidden or hand-waved safety, billing, or app-review risk.

## Required Surfaces

- Onboarding and auth
- Home
- Chat/composer with provider/model picker
- Terminal workbench with durable tabs
- Projects workbench
- Files and repo browser
- Preview, build, and deploy view
- Usage and budget dashboard
- Secrets and provider settings
- Inbox/notifications
- Admin/operator controls
- Workspace detail and admin controls for limits, suspension, and reactivation

## Functional Scope

### Chats

- Create durable chat sessions per workspace/project.
- Keep workspace, project, thread, and model context visible while chatting from mobile.
- Pick provider and model intentionally per session or turn.
- Let longer turns expand into a fuller compose posture on mobile without hiding the current context or exit path.
- Render assistant output in structured blocks when the product has enough truth to separate prose, file references, and work summaries.
- Support streamed assistant output, tool approvals, and structured errors.
- Preserve resumable state across retries and reconnects.

### Projects

- Keep project search, recent files, selected file context, and unsaved mobile drafts scoped by workspace + project.
- Make the active project root / working-directory anchor obvious when the user is moving between files, project detail, and terminal-linked flows.
- Load file bodies lazily so a large project can still be browsed from a phone without pretending the app is a full desktop IDE.
- Show preview/build/deploy posture next to files so editing and artifact actions stay attached to the same project truth.
- Preserve local file drafts across backgrounding and refresh without lying about server freshness.

### Execution

- Submit terminal, build, and deploy jobs as durable operations.
- Present terminal as a mobile workbench, not a fake desktop shell.
- Keep terminal sessions/tabs as first-class objects with rename, archive, replay, and reconnect-safe recovery.
- Run jobs in cloud-side execution contexts with policy checks and resource caps, while keeping local-process versus managed-isolation truth visible.
- Stream logs and status updates with replay-safe event sequencing.
- Produce artifacts and preview links that remain scoped and time-bounded.
- Inspect active and completed jobs, and allow cancel where the job state still permits it.

### Usage and Billing

- Maintain an internal ledger for estimated and settled cost.
- Enforce daily user and workspace limits, soft warnings, and hard stops.
- Attribute usage by provider, model, job type, and workspace.
- Support BYOK and platform-managed credentials with clear separation.
- Show reconciliation metadata, settlement source, and live threshold posture in the mobile dashboard.

### Safety

- Apply quotas across user, device, IP, workspace, provider key, concurrency, spend, and egress.
- Require explicit approval for destructive, privileged, or expensive actions.
- Provide audit trails, kill switch controls, step-up auth, and tenant suspension.
- Keep operator and workspace-owner privilege boundaries explicit in the API and UI.

## Launch-Safe MVP Scope

- First-class providers: OpenAI-compatible, Anthropic, Gemini, plus a local mock provider for testing.
- Local development execution adapter with production-oriented policy constraints.
- Canonical mobile IA is `Home / Chat / Terminal / Projects / Usage / More`, while legacy routes remain supported for compatibility.
- Preview/build/deploy support now splits by project type in the current mobile artifact pipeline:
  - `website` supports preview and deploy artifacts
  - `cloud-service` supports build/deploy package artifacts
  - `mobile-app` remains files/chat/terminal only
- Mobile billing and plan changes remain outside the app until app-store policy risk is resolved.
- Notification-device registration is in place, but full production push delivery remains a staged launch item.
- Cloud Run, GCS, and PostgreSQL deployment support is scaffolded, and the sandbox service now has a credential-gated managed-isolated executor path. The default safe assumption still remains the narrowed local runner unless that path is explicitly configured.

## Success Metrics

- Median chat turn starts streaming in under 2 seconds in normal conditions.
- A backgrounded run can be resumed with no duplicate job submission.
- Cost estimates and settled totals stay within an acceptable reconciliation band.
- Policy-blocked actions explain why they were blocked and what the user can do next.
