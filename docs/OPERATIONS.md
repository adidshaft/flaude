# Flaude Operations

## Operational Priorities

- Preserve budget integrity
- Contain abusive workloads fast
- Keep logs and events traceable without leaking secrets
- Make failures diagnosable by request, job, workspace, and provider

## Required Signals

- request id, stream id, run id, workspace id, device id
- job queue depth and retry counts
- job lease owner, lease expiry, last heartbeat, and reclaim count
- token estimate vs settled delta
- provider request id and settlement source
- provider rollout allowlist, rollout-enabled count, and `rollout_disabled` reasons
- callable-provider count, credential-ready count, and BYOK-only count from the provider catalog
- provider billing posture (`mock`, `staged off`, `workspace_byok`, `environment_managed`) on operator surfaces
- policy-block counts
- sandbox timeout and kill counts
- sandbox handoff failures between worker and sandbox service
- notification delivery failures
- notification receipt lag, `receipt_pending` age, and repeated receipt lookup errors
- notification delivery history visibility
- dead-device revocation counts after provider `DeviceNotRegistered` responses
- notification registration states for the current device (`permission_denied`, `unavailable`, `syncing`, `registered`, `failed`, `revoked`, `mismatch`)
- duplicate notification reopen suppression behavior when the same tap payload arrives twice
- execution manifest path and artifact manifest path
- sandbox adapter kind and execution policy on each run manifest
- API `/health` and worker `/healthz` runtime posture metadata
- database connectivity mode, driver, and remote/local posture from `/health`
- mobile startup readiness and first-focus timings for Home and Runs during manual release checks
- workspace cleanup failures and retained run roots
- worker health endpoint and minimum-instance status
- sandbox health endpoint, replay-block count, and internal-only ingress posture
- artifact store mode and storage bucket/prefix

## Core Runbooks

### Provider Outage

1. Mark provider degraded.
2. Disable high-cost models if necessary.
3. Surface precise error state in app.
4. Reconcile pending usage when provider recovers.

### Notification Delivery Incident

1. Inspect `receipt_pending` deliveries and confirm whether the worker is polling receipts or stalled.
2. Differentiate send rejection from receipt lag; only `delivered` means the provider confirmed the notification.
3. Revoke dead device tokens on `DeviceNotRegistered` responses and watch for churn spikes.
4. If receipt lookups are timing out, keep delivery state pending and avoid claiming success in user-facing comms.
5. If a current device is `revoked` or `mismatch`, use the app retry path or re-register that device before treating the alert lane as healthy again.

### Mobile Auth Or Workspace Context Incident

1. If the app starts returning 401s, confirm whether the access token refreshed successfully or the refresh token is already dead.
2. A dead refresh token should clear the local session and show a sign-in notice. If the tab shell stays mounted without redirecting, treat that as a client bug.
3. When reviewing a workspace-switch issue, verify the app returned to the tab root and that workspace-scoped queries were cleared before the new workspace summary loaded.
4. After a workspace switch, verify current-device notification registration re-syncs against the selected workspace instead of continuing to describe the prior one.
5. If a device sign-out fails server-side, prefer clearing the local session anyway. The control-plane truth is that the device must re-authenticate before any further operator action.

### Sandbox Incident

1. Stop new execution jobs.
2. Cancel or quarantine active runs.
3. Rotate any execution-scoped credentials.
4. Review risk events, run manifests, and artifacts for leakage.
5. Verify that ephemeral workspaces were removed and that only signed-off artifacts remain.
6. Confirm any non-default egress request either ran on a managed adapter or failed closed with `network_unavailable`.
7. Distinguish worker failure from sandbox failure before resuming traffic. A healthy worker with an unhealthy sandbox should still block command execution.

### Worker Recovery Incident

1. Inspect jobs stuck in `running` or `canceling` with expired `leaseExpiresAt`; those are the candidates for safe reclaim.
2. Confirm the affected job carries a `payload.remoteExecution` journal before allowing reclaim. Remote command jobs without a persisted execution journal should fail closed as `stale_state`, not be replayed.
3. If a user already requested cancel, expect `job.cancel_requested` first and `job.canceled` only after the remote sandbox confirms termination.
4. Watch `attemptCount` growth. Repeated reclaim of the same job is a signal to pause new execution and investigate worker or sandbox liveness before cost or duplicate side effects climb.
5. Treat stale-writer rejection as a safety signal, not a retry signal. If a worker can no longer patch remote execution state or finalize a claimed job because `leaseOwner` or `attemptCount` changed, another worker already owns recovery and the older attempt should be left to die quietly.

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
2. Verify workspace suspension blocks dashboard actions, deploys, provider-key operations, and admin edits from non-owners.
3. Confirm notification-device registration, revocation, and deep-link routing still behave correctly after auth refresh or app reinstall.
4. Confirm `/v1/notification-deliveries` returns workspace-scoped and current-device-scoped history with redacted payloads.
5. Confirm recent notification sends can pass through `receipt_pending` before becoming `delivered`, and that dead Expo tokens are revoked instead of retried forever.
6. Confirm usage live views reconcile estimated versus settled totals and expose threshold states.
7. Confirm `/v1/catalog/providers?workspaceId=<id>` reports the expected `runtimeMode`, credential sources, and readiness reasons before enabling live traffic.
8. Confirm the staged allowlist matches the intended launch posture. Providers outside `FLAUDE_LIVE_PROVIDER_ALLOWLIST` should stay visible but report `rollout_disabled`, not pretend to be credential-missing or live-callable.
9. Confirm `GET /v1/admin/workspaces/:id/runtime-posture` reports activation blockers, review warnings, live-callable provider counts, and the recent-risk summary before any live rollout.
10. Confirm workspace event review uses bounded `GET /v1/admin/workspaces/:id/audit-events?limit=<n>` queries and keeps risk-review traffic on bounded `GET /v1/admin/risk-events?workspaceId=<id>&limit=<n>` queries instead of loading unbounded workspace history.
11. Confirm no test or operator logs contain raw provider secrets or raw push tokens.
12. Confirm the worker service health endpoint responds and that production keeps at least one worker instance warm with CPU allocated so the poll loop cannot stall between requests.
13. Confirm API `/health` and worker `/healthz` expose the expected runtime mode, execution adapter kind, artifact-store mode, and receipt-tracking posture.
14. Confirm the sandbox service is deployed, reports healthy posture, and still rejects unsigned or replayed handoffs.
15. If the sandbox service restarts mid-run, the next poll should surface a terminal `sandbox_interrupted` failure instead of `execution_not_found`. That indicates the durability path is working and the operator is seeing an honest interruption reason.
16. Confirm a live sandbox cancel shows `canceling` or “cancel requested” until the worker receives terminal remote state; the UI must not claim a terminal cancel too early.
17. Confirm reclaimed remote jobs emit a recovery-flavored `job.updated` event rather than a second `job.started` event.
18. Confirm remote sandbox posture is truthful in the app and not shown as fully isolated if the executor kind is still `local_process`.
19. Confirm notification taps reopen the most specific available route. Exact `path` payloads should win; entity and screen fallback only apply when exact routing is absent.
20. Confirm the same notification tap payload does not double-route when delivered through both warm listener and cold-start recovery.
21. Confirm the More screen’s startup metrics populate with plausible boot and first-focus timings for the current session.
22. Confirm provider posture is glanceable at the summary level: callable now, credential ready, staged off, and BYOK-only.
23. Confirm Project, Usage, and Inbox do not fall into blank states on loading failure, reconnect, or empty data. Each surface should show a deliberate retry or empty-state explanation.
24. Confirm the Usage screen distinguishes settled totals from pending estimates and drift instead of flattening them into one spend number.
25. Confirm the Inbox cards reopen the most specific available context and do not imply that review-only notifications have a live reopen path.
26. Confirm the Project screen derives preview posture from the durable project record and recent project jobs, keeps the signed URL redacted, and routes build/deploy follow-up into Runs.
27. Confirm an expired session returns to sign-in with an explicit reason instead of silently spinning on API failures.
28. Confirm switching workspaces clears stale project/chat/run context before the new workspace summary loads.
29. Review the current release constraints before any store submission or billing change.

### Workspace Administration

1. Use `GET /v1/admin/workspaces/:id` to inspect the current workspace posture before changing limits.
2. Use `PATCH /v1/admin/workspaces/:id` for budget/token updates or suspend/reactivate actions.
3. Use `GET /v1/admin/workspaces/:id/runtime-posture` for the authenticated rollout checklist. It now returns rollout activation data as well as worker/API VPC egress, Cloud NAT posture, image-reference pinning, live-callable provider counts, provider credential posture, and a bounded recent-risk summary. This endpoint is intentionally admin-only and still requires fresh step-up auth.
4. Use `GET /v1/admin/workspaces/:id/audit-events?limit=<n>` for the workspace-scoped admin audit timeline. This endpoint is admin-only, requires fresh step-up auth, and supports bounded filters for request, correlation, project, job, chat-session, terminal-session, entity, and event type.
5. Use `GET /v1/admin/risk-events?workspaceId=<id>&limit=<n>` for the risk register only. It is not the raw workspace audit feed.
6. Require step-up auth before any admin mutation.
7. Treat `operator` role as global override and workspace `owner` as workspace-local admin only.
8. Record a risk event for every suspend/reactivate action.

### Cloud Run Deployment Notes

1. Run the API, worker, and sandbox as separate services.
2. Keep `FLAUDE_ENABLE_EMBEDDED_WORKER=false` in production.
3. Use `DB_CONNECTIVITY_MODE=connector` only if you intentionally want the Cloud SQL connector/socket path. Prefer `DB_CONNECTIVITY_MODE=private_ip` for the internal-launch path because it is the target posture for worker VPC routing and internal sandbox ingress.
4. Point `FLAUDE_DB_URL` at PostgreSQL, not a local file path. The deploy scripts generate the DSN for you; do not hand-roll socket URLs in production.
5. Use `FLAUDE_ARTIFACT_STORE=gcs` with a dedicated bucket and prefix so artifact access does not depend on instance-local disk.
6. Treat `FLAUDE_STORAGE_ROOT` as scratch space only when running on Cloud Run.
7. Set a minimum worker instance count and keep CPU allocated on the worker service so queued jobs do not stall during scale-to-zero or idle-throttling gaps.
8. For `DB_CONNECTIVITY_MODE=private_ip`, put both the API and worker on the serverless VPC connector, create the Cloud SQL private service connection, and then switch the sandbox to `SANDBOX_INGRESS=internal`. The deploy flow should fail closed if those pieces drift apart.
9. Keep worker-to-sandbox Cloud Run service identity enabled. Flaude now attaches an identity token for the sandbox audience and still requires the HMAC shared secret, so both IAM and request signing have to pass.
10. If the worker uses `WORKER_VPC_EGRESS=all-traffic`, add Cloud NAT or another controlled outbound path before you enable live providers. Otherwise provider calls can fail even while internal sandbox traffic succeeds.
11. Use the smoke test after deploy; it now validates health posture, database connectivity mode, API/worker VPC connector posture, IAM bindings, provider catalog metadata, and a real safe run (`echo smoke-run-ok`) through API -> worker -> sandbox.
12. Treat Cloud SQL changes as eventually consistent. If the private-IP patch is still running, retry after the operation becomes idle rather than forcing a second patch and creating a 409 race.
13. Treat sandbox `/tmp` storage as disposable scratch space only; no database access or shared writable volumes belong in the sandbox service.
14. Sandbox execution state now persists under the sandbox storage root so terminal runs can survive service restarts long enough for the worker to finish polling. Treat that state as control-plane-visible metadata, not as a durable artifact store.
15. Deploy scripts are now prebuilt-first. Individual service deploys default to `DEPLOY_IMAGE_MODE=prebuilt`, so they require the requested Artifact Registry tag instead of quietly paying for another build. Use `deploy/gcp/build-images.sh` once up front, then reuse that `IMAGE_TAG` across `deploy-sandbox.sh`, `deploy-api.sh`, and `deploy-worker.sh`.
16. Service deploys are digest-pinned by default. `DEPLOY_IMAGE_REFERENCE_MODE=digest` resolves each requested Artifact Registry tag to an immutable digest before Cloud Run rollout. Use `DEPLOY_IMAGE_REFERENCE_MODE=tag` only as an emergency fallback when digest resolution itself is the blocker.
17. Use `DEPLOY_IMAGE_MODE=build` only when you intentionally want a service deploy to trigger Cloud Build. Use `DEPLOY_IMAGE_MODE=auto` when you want a script to prefer an existing image and build once only if the tag is missing.
18. `PROVIDER_MODE=live` is fail-closed by default. Deploys now require at least one managed provider secret unless you explicitly set `ALLOW_BYOK_ONLY_LIVE_MODE=true` for a BYOK-only rollout.
19. `FLAUDE_LIVE_PROVIDER_ALLOWLIST` stages managed live providers individually. Leave Anthropic and Gemini visible but intentionally staged off until they are explicitly ready for traffic.
20. `deploy/gcp/provision-provider-secrets.sh` accepts both direct env vars and `*_FILE` inputs for provider keys. Prefer the file inputs in local automation so keys do not land in shell history.
21. If live providers run through worker VPC `all-traffic` egress, keep `ENABLE_CLOUD_NAT=true`. Flaude now blocks that posture when Cloud NAT is disabled because provider calls would otherwise fail at runtime.
22. Secret mounts can be deterministic too. Use `SECRET_BINDING_MODE=pinned SECRET_BINDING_VERSION=<n>` when you need Cloud Run to bind an exact Secret Manager version instead of following `:latest`.
23. Workspace provider keys are now admin-only controls. Use step-up auth before adding, rotating, or revoking a workspace BYOK credential from the mobile operator surface or the `/v1/provider-keys` API.
24. Risk events now move through `open -> acknowledged -> resolved`. Acknowledging documents review, but rollout warnings only clear after the event is explicitly resolved.

Example bootstrap:

`PROJECT_ID=your-project REGION=us-central1 ARTIFACT_BUCKET=your-flaude-artifacts ./deploy/gcp/bootstrap.sh`

Recommended prebuilt deploy:

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/build-images.sh`

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-sandbox.sh`

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-api.sh`

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-worker.sh`

Explicit build-during-deploy fallback:

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) DEPLOY_IMAGE_MODE=build ./deploy/gcp/deploy-sandbox.sh`

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) DEPLOY_IMAGE_MODE=build ./deploy/gcp/deploy-api.sh`

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) DEPLOY_IMAGE_MODE=build ./deploy/gcp/deploy-worker.sh`

Convenience full rollout:

`PROJECT_ID=your-project REGION=us-central1 IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-all.sh`

`deploy-all.sh` now checks for the requested images first. If the tag is already in Artifact Registry, the rollout reuses it. If the tag is missing, the script builds once, then pins the child deploys back to `DEPLOY_IMAGE_MODE=prebuilt` so the rollout does not pay for repeated Cloud Build runs. Child deploys still resolve those tags to immutable digests unless you override `DEPLOY_IMAGE_REFERENCE_MODE=tag`.

BYOK-only live rollout:

`PROJECT_ID=your-project REGION=us-central1 PROVIDER_MODE=live ALLOW_BYOK_ONLY_LIVE_MODE=true ./deploy/gcp/deploy-api.sh`

Use this only when you intentionally want the platform to run in live mode without any managed provider credits. The smoke test will still verify runtime mode, but it will skip the managed-provider availability assertion.

Provider secret inputs:

- `FLAUDE_OPENAI_API_KEY` or `FLAUDE_OPENAI_API_KEY_FILE`
- `FLAUDE_ANTHROPIC_API_KEY` or `FLAUDE_ANTHROPIC_API_KEY_FILE`
- `FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY` or `FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY_FILE`

`deploy/gcp/provision-provider-secrets.sh` accepts either direct env values or file paths for those inputs, which makes it easier to provision real keys from local secure files without pasting them into shell history.

Compromised workspace BYOK response:

1. Step up in the operator surface.
2. Revoke the affected workspace provider key from More -> Providers or `DELETE /v1/provider-keys/:id`.
3. Confirm `/v1/provider-keys?workspaceId=<id>` is empty or reflects only the replacement key.
4. Re-check `/v1/admin/workspaces/:id/runtime-posture` before switching traffic back to live.
5. Resolve the originating risk event only after the compromised credential is actually removed or rotated.

Environment contract:

- Use `PROJECT_ID`, `REGION`, and `ARTIFACT_BUCKET` as the deploy-time variables.
- Optional overrides live in `deploy/gcp/.env`, based on `deploy/gcp/env.example`.
- `DEPLOY_IMAGE_MODE=prebuilt|auto|build` controls whether deploy scripts require an existing image tag, prefer one but recover by building once, or force a fresh Cloud Build.
- `DEPLOY_IMAGE_REFERENCE_MODE=digest|tag` controls whether deploy scripts resolve Artifact Registry tags to immutable digests before rollout or fall back to raw tag references.
- `SECRET_BINDING_MODE=latest|pinned` controls whether Cloud Run secret bindings follow the latest enabled Secret Manager version or a specific pinned version.
- `SECRET_BINDING_VERSION=<n>` is required when `SECRET_BINDING_MODE=pinned`.
- `ALLOW_BYOK_ONLY_LIVE_MODE=true` is the explicit escape hatch for a live deployment that relies entirely on workspace BYOK instead of managed provider secrets.
- `FLAUDE_LIVE_PROVIDER_ALLOWLIST=openai[,anthropic,gemini]` controls which managed providers are actually callable in live mode. Omit it to use the OpenAI-first default.
- Treat `PROVIDER_MODE=mock` as the safe default until `/v1/catalog/providers?workspaceId=<id>` shows the intended provider readiness for the target workspace.
- Treat `EXECUTION_ADAPTER_KIND=managed_vendor` as the remote-service path. If the sandbox service URL or shared secret is missing, deploys should fail rather than silently dropping back to worker-local execution.
- Treat `SANDBOX_INGRESS=internal` as the private-launch target. It should only be used when the worker is already VPC-connected and Cloud SQL is already on private IP.
- The private-path rollout has now been exercised successfully against `DB_CONNECTIVITY_MODE=private_ip`, internal sandbox ingress, and a smoke run that completed through API -> worker -> sandbox. The remaining risk is posture drift, not basic private connectivity.

## Retention Notes

- Keep audit events longer than logs.
- Truncate or summarize oversized run output.
- Apply TTLs to previews and artifacts by default.

## Verification Evidence

- The launch-readiness integration coverage lives in `apps/api/src/server.test.ts` and `apps/api/src/server.launch.test.ts`.
- Shared API test setup lives in `apps/api/src/test-helpers.ts`.
- Mobile notification routing and registration helpers live in `apps/mobile/src/lib/notifications.ts`, `apps/mobile/src/lib/notification-device.ts`, and their tests.
- Mobile notification route resolution also lives in `apps/mobile/src/lib/notification-routing.ts`, including exact `path` handling and typed fallback routing.
- Mobile notification registration normalization and retry-state truth also live in `apps/mobile/src/lib/notification-registration.ts`.
- Mobile notification delivery history UI and API client coverage live in `apps/mobile/app/(tabs)/more.tsx` and `apps/mobile/src/lib/api.test.ts`.
- Provider rollout gating and readiness-copy coverage live in `packages/runtime/src/index.test.ts`, `apps/api/src/server.launch.test.ts`, and `apps/mobile/src/lib/provider-readiness.test.ts`.
- Mobile startup timing and first-focus diagnostics live in `apps/mobile/src/lib/startup-metrics.ts` and `apps/mobile/src/lib/startup-metrics.test.ts`.
- Worker notification delivery and receipt-polling coverage live in `apps/worker/src/notification-loop.ts` and `apps/worker/src/notification-loop.test.ts`.
- Mobile dashboard helpers for jobs and usage live in `apps/mobile/src/lib/dashboard.ts`, `apps/mobile/src/lib/jobs.ts`, and `apps/mobile/src/lib/usage.ts` with corresponding tests.
- Local artifact-store coverage lives in `packages/storage/src/index.test.ts`.
- Remote execution recovery coverage now spans `packages/db/src/index.test.ts`, `packages/execution/src/index.test.ts`, `packages/orchestrator/src/index.test.ts`, and `apps/api/src/server.launch.test.ts`.
- Deployment scaffolding lives in `Dockerfile.api`, `Dockerfile.worker`, `Dockerfile.sandbox`, `deploy/gcp/cloudbuild.yaml`, `deploy/gcp/deploy-sandbox.sh`, `deploy/gcp/deploy-api.sh`, and `deploy/gcp/deploy-worker.sh`.
- GCP rollout verification now also depends on `deploy/gcp/provision-network.sh`, `deploy/gcp/provision-sql.sh`, and `deploy/gcp/smoke-test.sh` to confirm private service networking, Cloud SQL posture, and internal sandbox rollout.
- Treat these tests as the minimum evidence set before shipping a new control-plane change.
