# Capability Matrix

This matrix is the closure-program source of truth for what Flaude can actually do today and what language the UI is allowed to use.

## Terminal

| Capability | Current code truth | Allowed user-facing claim |
| --- | --- | --- |
| Durable terminal session record | Yes. `terminal_sessions` exists in the DB and API. | `Persistent session` |
| Multi-tab switching | Yes. Multiple sessions can be open in parallel on mobile. | `Multiple tabs` |
| Parallel work across tabs | Yes, with a durable session reservation that allows only one active command per session. | `Parallel tabs, one active command per tab` |
| Scrollback replay after reconnect | Yes, via terminal events and session detail APIs. | `Reconnect-safe replay` |
| PTY semantics | No. Commands are job-backed and non-PTY. | `Not a full shell` |
| Post-spawn input | Partial. Line input is available only when the active job is attached to the remote sandbox service and that service is using the local child-process executor. Direct local jobs and managed-isolated jobs do not support it. | `Line input on supported tabs` |
| Interactive prompt support | Limited. There is no PTY, no byte-stream stdin, and no shell prompt continuity between commands. | `Interactive prompts limited` |
| Interrupt/cancel | Partial. Command jobs can be canceled, but not as a full PTY signal model. | `Cancel supported when the linked job is cancelable` |
| Command history | Yes in the mobile workbench draft/history layer. | `Recent commands` |
| Durable background process hosting | No. Long-lived background-process semantics are not a supported product claim. | `Unsupported` |

## Execution Isolation

| Execution posture | Current code truth | Allowed user-facing claim |
| --- | --- | --- |
| `adapterKind=local_process` | Command runs on a local-process executor with app-level command policy only. | `Local fallback runner` |
| `adapterKind=managed_vendor` plus `executorKind=local_process` | A remote sandbox service boundary exists, but the executor is still local-process. This is not managed isolation. | `Remote execution service with local-process executor` |
| `adapterKind=managed_vendor` plus `executorKind=managed_vendor` | A real managed-isolated path exists through the sandbox service when explicit Vercel Sandbox credentials are configured and healthy. | `Managed isolated sandbox` |
| Deny-all egress | Only truthful when enforced by the active executor, not just by policy metadata. | `Blocked by policy` only if enforced by the active executor |
| Allowlist egress | Only truthful when the executor explicitly supports and enforces it. | `Approved outbound access` only when `allowlistEgressSupported=true` and the active executor is not local-process |

## Commands

| Capability class | Current audit status | Closure direction |
| --- | --- | --- |
| Read-only workspace inspection (`pwd`, `ls`, `cat`, `find`, `rg`, `sed`) | broadly supported | keep |
| Script and interpreter execution (`node`, `python`, `python3`, `sh`) | blocked on the local-process executor path | keep blocked unless a stronger executor is active |
| Package management (`npm`, `pnpm`) | blocked on the local-process executor path | keep blocked unless a stronger executor enforces egress/isolation |
| Network tooling (`curl`, `wget`, `ssh`, `scp`, `nc`) | blocked by policy on the narrowed path | keep blocked |
| Container and infra tooling (`docker`, `kubectl`) | blocked by policy | keep blocked |
| Deploy/publish style commands | approval-required or blocked depending on pattern | keep approval and narrow further where needed |
| `git` mutating subcommands (`push`, `clone`, write-style flows) | blocked on the local-process executor path | keep blocked |
| `git` read-only subcommands (`status`, `diff`, `log`, `show`, `branch`, `rev-parse`) | allowed | keep |

## Build and Deploy

| Project type | Current code truth | Allowed claim |
| --- | --- | --- |
| Website | Static preview build and deploy artifact creation are supported. API accepts build/deploy for this type. | `Build preview` and `Deploy artifact` |
| Cloud service | Source-package build and deploy artifacts are supported as `.tar.gz` outputs. No broad runtime hosting, framework detection, or live service deployment target is implied. | `Build package`, `Create deploy package`, and `Download package` |
| Mobile app | No real mobile build pipeline exists in this repo path. API returns `project_type_unsupported`. | `Files, chat, and terminal only` |

## Providers

| Dimension | Truth source | Required UX posture |
| --- | --- | --- |
| Capability profile | `packages/runtime/src/index.ts` model catalog | show streaming, tool use, structured output, image support, and context size |
| Per-thread provider/model selection | `chat_sessions.provider_id` and `chat_sessions.model_id` | keep model choice visible in Chat and restore it per thread |
| Per-thread conversation mode | `chat_sessions.conversation_mode` plus runtime prompt/budget policy | show `Planning` / `Fast` in Chat, but describe them as runtime bias rather than provider-native reasoning control |
| Live-callability | provider readiness | never flatten into a generic ready state |
| Credential source | provider readiness | distinguish BYOK, platform-managed, mock, unavailable |
| Request path | provider readiness | distinguish live, mock, disabled |
| Rollout posture | provider readiness | distinguish staged off from missing credentials |
| Cost posture | provider catalog and pricing registry | distinguish cheap/balanced/expensive and live billing posture |
| Mobile glanceable UI | `apps/mobile/src/lib/provider-readiness.ts` | show capability pills plus billing/request-path posture in Chat and More |

## Chat Controls

| Capability | Current code truth | Allowed claim |
| --- | --- | --- |
| Model switcher near composer | Yes. Thread-local selector is visible in Chat. | `Model per chat` |
| Conversation mode near composer | Yes. `Planning` and `Fast` are visible in Chat and stored per thread. | `Mode per chat` |
| Planning mode effect | Partial but real. Runtime preserves a larger recent-history window and fuller response budget. | `Deeper planning bias` |
| Fast mode effect | Partial but real. Runtime narrows recent-history and response budget for lower-latency bias. | `Faster execution bias` |
| Provider-native reasoning controls | No general backend guarantee yet. | `Unsupported claim` |
| Media upload from Chat composer | No. Mobile chat composer does not yet upload media. | `Unavailable in beta` |
| Add-context mentions/workflows | Partial. Chat can insert explicit text context from current project, thread, CLI, or recent workflow state. | `Add current context` |

## Release and Billing

| Area | Current truth |
| --- | --- |
| Mobile billing | outside app |
| In-app credit packs | unsupported |
| Release mode | operator-gated beta companion |
| Consumer remote-desktop positioning | unsupported |
