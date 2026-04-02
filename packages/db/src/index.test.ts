import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { encryptSecret } from "@flaude/security";
import { FlaudeStore } from "./index";

const tempRoots: string[] = [];

afterEach(async () => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (!root) {
      continue;
    }
    await rm(root, { force: true, recursive: true });
  }
});

describe("@flaude/db notifications", () => {
  it("enqueues deliveries and records attempts per notification-device pair", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-notifications-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "owner@example.com",
        name: "Owner",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Workspace",
        ownerUserId: user.id,
      });

      await store.upsertNotificationDevice({
        appVersion: "1.0.0",
        deviceId: "device-expo",
        locale: "en-US",
        platform: "ios",
        pushTokenCiphertext: encryptSecret("ExponentPushToken[expo123]", "test-secret"),
        pushTokenHint: "Expone...po123",
        userId: user.id,
        workspaceId: workspace.id,
      });
      await store.upsertNotificationDevice({
        appVersion: "1.0.0",
        deviceId: "device-plain",
        locale: "en-US",
        platform: "android",
        pushTokenCiphertext: encryptSecret("plain-device-token", "test-secret"),
        pushTokenHint: "plain-...oken",
        userId: user.id,
        workspaceId: null,
      });

      const notification = await store.createNotification({
        body: "Your build finished.",
        entityId: "job_123",
        entityType: "job",
        kind: "job",
        title: "Build complete",
        userId: user.id,
        workspaceId: workspace.id,
      });

      const claims = await store.claimPendingNotificationDeliveries(10);
      expect(claims).toHaveLength(2);
      expect(claims[0]?.delivery.status).toBe("processing");
      expect(claims[0]?.delivery.attemptCount).toBe(1);
      expect(claims.map((claim) => claim.notification.id)).toEqual([notification.id, notification.id]);

      const expoClaim = claims.find((claim) => claim.device.deviceId === "device-expo");
      const plainClaim = claims.find((claim) => claim.device.deviceId === "device-plain");
      expect(expoClaim).toBeTruthy();
      expect(plainClaim).toBeTruthy();

      const expoAttempt = await store.startNotificationDeliveryAttempt({
        claim: expoClaim!,
        provider: "expo",
      });
      const expoTicketedDelivery = await store.finishNotificationDeliveryAttempt({
        attemptId: expoAttempt.id,
        deliveryAttemptCount: expoClaim!.delivery.attemptCount,
        deliveryId: expoClaim!.delivery.id,
        outcome: "receipt_pending",
        requestId: "ticket_123",
        response: {
          data: [{ id: "ticket_123", status: "ok" }],
        },
      });
      const receiptClaims = await store.claimReceiptPendingNotificationDeliveries(10, 0);
      expect(receiptClaims).toHaveLength(1);
      expect(receiptClaims[0]?.attempt?.requestId).toBe("ticket_123");
      expect(receiptClaims[0]?.delivery.status).toBe("receipt_pending");

      const expoDelivery = await store.finishNotificationDeliveryAttempt({
        attemptId: receiptClaims[0]!.attempt!.id,
        deliveryAttemptCount: receiptClaims[0]!.delivery.attemptCount,
        deliveryId: receiptClaims[0]!.delivery.id,
        outcome: "delivered",
        requestId: receiptClaims[0]!.attempt!.requestId,
        response: {
          receipt: { status: "ok" },
        },
      });

      const plainAttempt = await store.startNotificationDeliveryAttempt({
        claim: plainClaim!,
        provider: "unsupported",
      });
      const plainDelivery = await store.finishNotificationDeliveryAttempt({
        attemptId: plainAttempt.id,
        deliveryAttemptCount: plainClaim!.delivery.attemptCount,
        deliveryId: plainClaim!.delivery.id,
        errorMessage: "unsupported_push_token_format",
        outcome: "skipped",
        response: { reason: "unsupported_push_token_format" },
      });

      expect(expoTicketedDelivery?.status).toBe("receipt_pending");
      expect(expoDelivery?.status).toBe("delivered");
      expect(plainDelivery?.status).toBe("skipped");

      const secondWorkspace = await store.createWorkspace({
        name: "Other Workspace",
        ownerUserId: user.id,
      });
      await store.createNotification({
        body: "Usage cap warning.",
        entityId: "usage_456",
        entityType: "workspace",
        kind: "usage",
        title: "Budget warning",
        userId: user.id,
        workspaceId: secondWorkspace.id,
      });

      const firstWorkspaceHistory = await store.listNotificationDeliveriesByDevice(
        user.id,
        "device-plain",
        10,
        workspace.id,
      );
      expect(firstWorkspaceHistory).toHaveLength(1);
      expect(firstWorkspaceHistory[0]?.delivery.workspaceId).toBe(workspace.id);

      const expoWorkspaceHistory = await store.listNotificationDeliveriesByDevice(
        user.id,
        "device-expo",
        10,
        workspace.id,
      );
      expect(expoWorkspaceHistory[0]?.delivery.status).toBe("delivered");
      expect(expoWorkspaceHistory[0]?.attempts[0]?.outcome).toBe("delivered");

      const remaining = await store.claimPendingNotificationDeliveries(10);
      expect(remaining).toHaveLength(1);
      expect(remaining[0]?.delivery.workspaceId).toBe(secondWorkspace.id);
    } finally {
      await store.close();
    }
  }, 15_000);
});

describe("@flaude/db jobs", () => {
  it("claims queued jobs and reclaims expired remote sandbox jobs with leases", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-jobs-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "jobs@example.com",
        name: "Jobs",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Jobs Workspace",
        ownerUserId: user.id,
      });

      const queuedJob = await store.createJob({
        idempotencyKey: "job-queued-1",
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      const firstClaim = await store.claimNextRunnableJob("worker_a", 5_000);
      expect(firstClaim).toMatchObject({
        claimedFromStatus: "queued",
        job: {
          id: queuedJob.id,
          status: "running",
        },
      });
      expect(firstClaim?.job.attemptCount).toBe(1);
      expect(firstClaim?.job.leaseOwner).toBe("worker_a");
      expect(firstClaim?.job.leaseExpiresAt).toEqual(expect.any(String));
      expect(await store.renewJobLease(queuedJob.id, "worker_a", 1, 5_000)).toBe(true);

      const reclaimedSource = await store.createJob({
        idempotencyKey: "job-reclaim-1",
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });
      const staleLeaseTime = new Date(Date.now() - 60_000).toISOString();
      await store.updateJob(reclaimedSource.id, {
        attemptCount: 1,
        leaseExpiresAt: staleLeaseTime,
        leaseOwner: "worker_stale",
        lastHeartbeatAt: staleLeaseTime,
        payload: {
          remoteExecution: {
            acceptedAt: staleLeaseTime,
            adapterKind: "managed_vendor",
            cancelDispatchedAt: null,
            cancelRequestedAt: null,
            cursor: 3,
            executionId: "sandbox_exec_123",
            executorKind: "local_process",
            lastErrorCode: null,
            lastErrorMessage: null,
            lastPolledAt: staleLeaseTime,
            remoteStatus: "running",
          },
        },
        startedAt: staleLeaseTime,
        status: "running",
      });

      const reclaimed = await store.claimNextRunnableJob("worker_b", 5_000);
      expect(reclaimed).toMatchObject({
        claimedFromStatus: "running",
        job: {
          id: reclaimedSource.id,
          status: "running",
        },
      });
      expect(reclaimed?.job.attemptCount).toBe(2);
      expect(reclaimed?.job.leaseOwner).toBe("worker_b");
      expect(reclaimed?.job.payload).toMatchObject({
        remoteExecution: {
          executionId: "sandbox_exec_123",
        },
      });
    } finally {
      await store.close();
    }
  });

  it("rejects stale lease writers and preserves monotonic remote execution state", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-job-concurrency-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "jobs-concurrency@example.com",
        name: "Jobs Concurrency",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Concurrency Workspace",
        ownerUserId: user.id,
      });

      const remoteJob = await store.createJob({
        command: "echo durable",
        idempotencyKey: "job-concurrency-1",
        payload: {
          cancelRequestedAt: "2026-03-31T00:00:00.000Z",
          remoteExecution: {
            acceptedAt: "2026-03-31T00:00:00.000Z",
            adapterKind: "managed_vendor",
            cancelDispatchedAt: null,
            cancelRequestedAt: "2026-03-31T00:00:00.000Z",
            cursor: 3,
            executionId: "sandbox_exec_concurrency",
            executorKind: "local_process",
            lastErrorCode: null,
            lastErrorMessage: null,
            lastPolledAt: "2026-03-31T00:00:01.000Z",
            remoteStatus: "running",
          },
        },
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      const staleLeaseTime = new Date(Date.now() - 60_000).toISOString();
      await store.updateJob(remoteJob.id, {
        attemptCount: 1,
        lastHeartbeatAt: staleLeaseTime,
        leaseExpiresAt: staleLeaseTime,
        leaseOwner: "worker_old",
        startedAt: staleLeaseTime,
        status: "running",
      });

      const reclaimed = await store.claimNextRunnableJob("worker_new", 5_000);
      expect(reclaimed).toMatchObject({
        claimedFromStatus: "running",
        job: {
          id: remoteJob.id,
          leaseOwner: "worker_new",
          status: "canceling",
        },
      });
      expect(reclaimed?.job.attemptCount).toBe(2);

      expect(await store.renewJobLease(remoteJob.id, "worker_old", 1, 5_000)).toBe(false);
      expect(
        await store.updateClaimedJob(remoteJob.id, "worker_old", 1, {
          finishedAt: new Date().toISOString(),
          status: "succeeded",
        }),
      ).toBeNull();

      await store.patchJobRemoteExecution(
        remoteJob.id,
        "worker_new",
        reclaimed!.job.attemptCount,
        {
          cursor: 5,
          executionId: "sandbox_exec_concurrency",
          executorKind: "local_process",
          lastPolledAt: "2026-03-31T00:00:05.000Z",
          remoteStatus: "running",
        },
        null,
      );
      await store.patchJobRemoteExecution(
        remoteJob.id,
        "worker_new",
        reclaimed!.job.attemptCount,
        {
          cursor: 4,
          executionId: "sandbox_exec_concurrency",
          executorKind: "local_process",
          lastPolledAt: "2026-03-31T00:00:04.000Z",
          remoteStatus: "queued",
        },
        null,
      );

      const latest = await store.getJob(remoteJob.id);
      expect(latest?.payload).toMatchObject({
        cancelRequestedAt: "2026-03-31T00:00:00.000Z",
        remoteExecution: {
          cursor: 5,
          executionId: "sandbox_exec_concurrency",
          remoteStatus: "running",
        },
      });
      expect((latest?.payload.remoteExecution as Record<string, unknown>).lastPolledAt).toBe("2026-03-31T00:00:05.000Z");
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db ai disclosure acknowledgements", () => {
  it("stores workspace and provider acknowledgements per user and updates the latest audit fields", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-ai-disclosure-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const owner = await store.registerUser({
        email: "disclosure@example.com",
        name: "Disclosure Owner",
        passwordHash: "password-hash",
      });
      const otherUser = await store.registerUser({
        email: "other-disclosure@example.com",
        name: "Other User",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Disclosure Workspace",
        ownerUserId: owner.id,
      });

      const first = await store.acknowledgeAiDisclosure({
        credentialSource: "workspace_byok",
        lastDeviceId: "device_a",
        modelId: "openai/gpt-5.4",
        modelLabel: "OpenAI GPT-5.4",
        providerId: "openai",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "Planning thread",
        userId: owner.id,
        workspaceId: workspace.id,
      });

      expect(first.providerId).toBe("openai");
      expect(first.firstAcknowledgedAt).toBe(first.acknowledgedAt);
      expect(first.lastDeviceId).toBe("device_a");

      const updated = await store.acknowledgeAiDisclosure({
        credentialSource: "environment_managed",
        lastDeviceId: "device_b",
        modelId: "openai/gpt-5.4-mini",
        modelLabel: "OpenAI GPT-5.4 Mini",
        providerId: "openai",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "Fast thread",
        userId: owner.id,
        workspaceId: workspace.id,
      });

      expect(updated.id).toBe(first.id);
      expect(updated.firstAcknowledgedAt).toBe(first.firstAcknowledgedAt);
      expect(updated.acknowledgedAt >= first.acknowledgedAt).toBe(true);
      expect(updated.modelLabel).toBe("OpenAI GPT-5.4 Mini");
      expect(updated.threadLabel).toBe("Fast thread");
      expect(updated.lastDeviceId).toBe("device_b");

      await store.acknowledgeAiDisclosure({
        credentialSource: "workspace_byok",
        lastDeviceId: "device_other",
        modelId: "anthropic/claude-sonnet-4.5",
        modelLabel: "Claude Sonnet 4.5",
        providerId: "anthropic",
        providerLabel: "Anthropic",
        requestPath: "live",
        threadLabel: "Other user thread",
        userId: otherUser.id,
        workspaceId: workspace.id,
      });

      const ownerAcks = await store.listAiDisclosureAcknowledgements(owner.id, workspace.id);
      expect(ownerAcks).toHaveLength(1);
      expect(ownerAcks[0]?.providerId).toBe("openai");
      expect(ownerAcks[0]?.userId).toBe(owner.id);

      const fetched = await store.getAiDisclosureAcknowledgement(owner.id, workspace.id, "openai");
      expect(fetched).toMatchObject({
        credentialSource: "environment_managed",
        modelId: "openai/gpt-5.4-mini",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "Fast thread",
        userId: owner.id,
        workspaceId: workspace.id,
      });
      expect(await store.getAiDisclosureAcknowledgement(owner.id, workspace.id, "anthropic")).toBeNull();
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db terminal sessions", () => {
  it("persists terminal tabs, updates their durable state, and links job history", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-terminal-sessions-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "terminal@example.com",
        name: "Terminal",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Terminal Workspace",
        ownerUserId: user.id,
      });
      const project = await store.createProject({
        name: "CLI Project",
        type: "website",
        workspaceId: workspace.id,
      });

      const terminalSession = await store.createTerminalSession({
        projectId: project.id,
        title: "CLI tab",
        workspaceId: workspace.id,
      });
      expect(terminalSession.status).toBe("idle");

      const commandJob = await store.createJob({
        command: "git status",
        idempotencyKey: "terminal-job-1",
        projectId: project.id,
        requestedBy: user.id,
        terminalSessionId: terminalSession.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      const updatedSession = await store.updateTerminalSession(terminalSession.id, {
        currentJobId: commandJob.id,
        lastCommandAt: commandJob.createdAt,
        status: "running",
      });
      expect(updatedSession).toMatchObject({
        currentJobId: commandJob.id,
        lastCommandAt: commandJob.createdAt,
        status: "running",
      });

      const blockedReservation = await store.reserveTerminalSessionCommand({
        currentJobId: "job_second",
        lastCommandAt: new Date(Date.now() + 1_000).toISOString(),
        projectId: project.id,
        terminalSessionId: terminalSession.id,
      });
      expect(blockedReservation).toBeNull();

      await store.updateJob(commandJob.id, {
        finishedAt: new Date(Date.now() + 2_000).toISOString(),
        status: "succeeded",
      });

      const resumedReservation = await store.reserveTerminalSessionCommand({
        currentJobId: "job_second",
        lastCommandAt: new Date(Date.now() + 3_000).toISOString(),
        projectId: project.id,
        terminalSessionId: terminalSession.id,
      });
      expect(resumedReservation).toMatchObject({
        currentJobId: "job_second",
        status: "running",
      });

      const listedSessions = await store.listTerminalSessions(workspace.id, { limit: 10 });
      expect(listedSessions[0]?.id).toBe(terminalSession.id);

      const linkedJobs = await store.listJobsByTerminalSession(terminalSession.id, 10);
      expect(linkedJobs).toHaveLength(1);
      expect(linkedJobs[0]?.terminalSessionId).toBe(terminalSession.id);

      const archivedSession = await store.updateTerminalSession(terminalSession.id, {
        currentJobId: null,
        status: "archived",
      });
      expect(archivedSession?.status).toBe("archived");

      const activeSessions = await store.listTerminalSessions(workspace.id, { includeArchived: false, limit: 10 });
      expect(activeSessions).toHaveLength(0);
      const archivedSessions = await store.listTerminalSessions(workspace.id, { includeArchived: true, limit: 10 });
      expect(archivedSessions[0]?.status).toBe("archived");
    } finally {
      await store.close();
    }
  });

  it("only clears the current job pointer when the same command still owns the terminal tab", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-terminal-cas-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "terminal-cas@example.com",
        name: "Terminal CAS",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Terminal CAS Workspace",
        ownerUserId: user.id,
      });

      const terminalSession = await store.createTerminalSession({
        projectId: null,
        title: "CLI tab",
        workspaceId: workspace.id,
      });

      const running = await store.updateTerminalSessionIfCurrentJobMatches(terminalSession.id, null, {
        currentJobId: "job_first",
        status: "running",
        updatedAt: "2026-04-01T00:00:00.000Z",
      });
      expect(running).toMatchObject({
        currentJobId: "job_first",
        status: "running",
      });

      await store.updateTerminalSession(terminalSession.id, {
        currentJobId: "job_second",
        status: "running",
        updatedAt: "2026-04-01T00:00:01.000Z",
      });

      const staleRelease = await store.updateTerminalSessionIfCurrentJobMatches(terminalSession.id, "job_first", {
        currentJobId: null,
        status: "idle",
        updatedAt: "2026-04-01T00:00:02.000Z",
      });
      expect(staleRelease).toBeNull();

      const latest = await store.getTerminalSession(terminalSession.id);
      expect(latest).toMatchObject({
        currentJobId: "job_second",
        status: "running",
      });
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db idempotency", () => {
  it("claims once, completes once, and rejects mismatched reuse", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-idempotency-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const first = await store.beginIdempotency("chat:session_1", "key-1", "hash-1");
      expect(first).toEqual({
        state: "claimed",
      });

      const pending = await store.beginIdempotency("chat:session_1", "key-1", "hash-1");
      expect(pending).toEqual({
        state: "pending",
      });

      await store.completeIdempotency("chat:session_1", "key-1", "hash-1", {
        jobId: "job_1",
        messageId: "message_1",
      });

      const completed = await store.beginIdempotency("chat:session_1", "key-1", "hash-1");
      expect(completed).toEqual({
        responseJson: {
          jobId: "job_1",
          messageId: "message_1",
        },
        state: "completed",
      });

      const mismatch = await store.beginIdempotency("chat:session_1", "key-1", "hash-2");
      expect(mismatch).toEqual({
        state: "mismatch",
      });
    } finally {
      await store.close();
    }
  });

  it("allows one concurrent claim and releases pending placeholders after failure", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-idempotency-concurrency-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const [first, second] = await Promise.all([
        store.beginIdempotency("job:workspace_1:sandbox_command", "key-2", "hash-1"),
        store.beginIdempotency("job:workspace_1:sandbox_command", "key-2", "hash-1"),
      ]);

      expect([first.state, second.state].sort()).toEqual(["claimed", "pending"]);

      await store.releaseIdempotency("job:workspace_1:sandbox_command", "key-2", "hash-1");

      const reclaimed = await store.beginIdempotency("job:workspace_1:sandbox_command", "key-2", "hash-1");
      expect(reclaimed).toEqual({
        state: "claimed",
      });
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db risk events", () => {
  it("lists bounded risk events, acknowledges them, and resolves them with operator notes", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-risk-events-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const owner = await store.registerUser({
        email: "owner-risk@example.com",
        name: "Owner",
        passwordHash: "password-hash",
      });
      const operator = await store.registerUser({
        email: "operator-risk@example.com",
        name: "Operator",
        passwordHash: "password-hash",
        role: "operator",
      });
      const workspace = await store.createWorkspace({
        name: "Risk Workspace",
        ownerUserId: owner.id,
      });

      const first = await store.createRiskEvent({
        action: "block",
        reason: "Burst traffic pattern detected.",
        score: 72,
        severity: "high",
        userId: owner.id,
        workspaceId: workspace.id,
      });
      const second = await store.createRiskEvent({
        action: "observe",
        reason: "Manual review requested.",
        score: 18,
        severity: "low",
        userId: owner.id,
        workspaceId: workspace.id,
      });
      const audited = await store.createRiskEvent({
        action: "suspend",
        payload: {
          auditContext: {
            correlationId: "corr_risk_1",
            policy: {
              decision: "suspend",
            },
            requestId: "req_risk_1",
            userId: operator.id,
          },
        },
        reason: "Operator suspended workspace during audit.",
        score: 100,
        severity: "critical",
        userId: operator.id,
        workspaceId: workspace.id,
      });

      const bounded = await store.listRiskEvents(workspace.id, { limit: 1 });
      expect(bounded).toHaveLength(1);
      expect(bounded[0]?.id).toBe(audited.id);

      const acknowledged = await store.acknowledgeRiskEvent({
        acknowledgedByUserId: operator.id,
        id: first.id,
        resolutionNote: "Reviewed and accepted during launch rehearsal.",
      });
      expect(acknowledged).toMatchObject({
        acknowledgedByUserId: operator.id,
        resolutionNote: "Reviewed and accepted during launch rehearsal.",
        status: "acknowledged",
      });
      expect(acknowledged?.acknowledgedAt).toBeTruthy();

      const resolved = await store.resolveRiskEvent({
        id: first.id,
        resolutionNote: "False positive confirmed and rollout can continue.",
        resolvedByUserId: operator.id,
      });
      expect(resolved).toMatchObject({
        acknowledgedByUserId: operator.id,
        resolvedByUserId: operator.id,
        resolutionNote: "False positive confirmed and rollout can continue.",
        status: "resolved",
      });
      expect(resolved?.resolvedAt).toBeTruthy();

      const fetched = await store.getRiskEventById(first.id);
      expect(fetched).toMatchObject({
        acknowledgedByUserId: operator.id,
        resolvedByUserId: operator.id,
        status: "resolved",
      });

      const auditedFetched = await store.getRiskEventById(audited.id);
      expect(auditedFetched?.payload).toMatchObject({
        auditContext: {
          correlationId: "corr_risk_1",
          policy: {
            decision: "suspend",
          },
          requestId: "req_risk_1",
          userId: operator.id,
        },
      });

      const history = await store.listRiskEvents(workspace.id, { limit: 10 });
      expect(history.find((event) => event.id === first.id)).toMatchObject({
        status: "resolved",
      });
      expect(history.find((event) => event.id === second.id)).toMatchObject({
        status: "open",
      });
      expect(history.find((event) => event.id === audited.id)?.payload).toMatchObject({
        auditContext: {
          correlationId: "corr_risk_1",
          requestId: "req_risk_1",
        },
      });

      const activeOnly = await store.listRiskEvents(workspace.id, {
        limit: 10,
        status: "active",
      });
      expect(activeOnly.map((event) => event.id)).toEqual([audited.id, second.id]);

      const resolvedOnly = await store.listRiskEvents(workspace.id, {
        limit: 10,
        status: "resolved",
      });
      expect(resolvedOnly.map((event) => event.id)).toEqual([first.id]);
    } finally {
      await store.close();
    }
  });

  it("merges repeated active risk events by aggregation key and sorts by last sighting", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-risk-aggregate-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const owner = await store.registerUser({
        email: "owner-risk-aggregate@example.com",
        name: "Owner Aggregate",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Aggregate Workspace",
        ownerUserId: owner.id,
      });

      const first = await store.createOrMergeRiskEvent({
        action: "block",
        aggregationKey: "policy_blocked:test",
        jobId: "job_block_1",
        payload: {
          auditContext: {
            requestId: "req_block_1",
          },
          kind: "policy_blocked",
        },
        reason: "Command matches a blocked network or abuse pattern.",
        score: 90,
        severity: "high",
        userId: owner.id,
        workspaceId: workspace.id,
      });
      const other = await store.createRiskEvent({
        action: "observe",
        reason: "Independent operator note.",
        score: 20,
        severity: "low",
        userId: owner.id,
        workspaceId: workspace.id,
      });
      const merged = await store.createOrMergeRiskEvent({
        action: "block",
        aggregationKey: "policy_blocked:test",
        jobId: "job_block_2",
        payload: {
          auditContext: {
            requestId: "req_block_2",
          },
          kind: "policy_blocked",
        },
        reason: "Command matches a blocked network or abuse pattern.",
        score: 90,
        severity: "high",
        userId: owner.id,
        workspaceId: workspace.id,
      });

      expect(merged.id).toBe(first.id);
      expect(merged.payload).toMatchObject({
        aggregationKey: "policy_blocked:test",
        auditContext: {
          requestId: "req_block_2",
        },
        firstSeenAt: expect.any(String),
        kind: "policy_blocked",
        lastSeenAt: expect.any(String),
        occurrenceCount: 2,
        recentJobIds: ["job_block_1", "job_block_2"],
      });

      const active = await store.listRiskEvents(workspace.id, {
        limit: 10,
        status: "active",
      });
      expect(active.map((event) => event.id)).toEqual([first.id, other.id]);
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db job leases", () => {
  it("reclaims only managed remote executions and preserves canceling state", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-job-leases-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "owner-jobs@example.com",
        name: "Owner",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Lease Workspace",
        ownerUserId: user.id,
      });

      const localJob = await store.createJob({
        command: "echo local",
        idempotencyKey: "job-local-running",
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });
      const remoteJob = await store.createJob({
        command: "echo remote",
        idempotencyKey: "job-remote-canceling",
        payload: {
          cancelRequestedAt: "2026-03-31T00:00:00.000Z",
          remoteExecution: {
            acceptedAt: "2026-03-31T00:00:00.000Z",
            adapterKind: "managed_vendor",
            cancelDispatchedAt: null,
            cancelRequestedAt: "2026-03-31T00:00:00.000Z",
            cursor: 2,
            executionId: "remote_exec_1",
            executorKind: "local_process",
            lastErrorCode: null,
            lastErrorMessage: null,
            lastPolledAt: "2026-03-31T00:00:01.000Z",
            remoteStatus: "running",
          },
        },
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      await store.updateJob(localJob.id, {
        attemptCount: 1,
        lastHeartbeatAt: "2026-03-31T00:00:01.000Z",
        leaseExpiresAt: "2026-03-31T00:00:02.000Z",
        leaseOwner: "worker_old",
        startedAt: "2026-03-31T00:00:00.000Z",
        status: "running",
      });
      const staleLeaseTime = new Date(Date.now() - 60_000).toISOString();
      await store.updateJob(remoteJob.id, {
        attemptCount: 1,
        lastHeartbeatAt: staleLeaseTime,
        leaseExpiresAt: staleLeaseTime,
        leaseOwner: "worker_old",
        startedAt: staleLeaseTime,
        status: "canceling",
      });

      const claimed = await store.claimNextRunnableJob("worker_new", 60_000);
      expect(claimed).toMatchObject({
        claimedFromStatus: "canceling",
        job: {
          id: remoteJob.id,
          leaseOwner: "worker_new",
          status: "canceling",
        },
      });
      expect(claimed?.job.attemptCount).toBe(2);

      const untouchedLocalJob = await store.getJob(localJob.id);
      expect(untouchedLocalJob).toMatchObject({
        id: localJob.id,
        leaseOwner: "worker_old",
        status: "running",
      });
      expect(untouchedLocalJob?.attemptCount).toBe(1);
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db provider keys", () => {
  it("lists and revokes workspace-scoped provider keys", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-provider-keys-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const owner = await store.registerUser({
        email: "owner-provider@example.com",
        name: "Owner",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Provider Workspace",
        ownerUserId: owner.id,
      });

      const saved = await store.saveProviderKey({
        label: "Workspace OpenAI",
        providerId: "openai",
        secretCiphertext: encryptSecret("sk-provider-1234567890", "test-secret"),
        secretHint: "sk-p...7890",
        userId: owner.id,
        workspaceId: workspace.id,
      });
      expect(saved?.providerId).toBe("openai");

      const listed = await store.listProviderKeys(workspace.id);
      expect(listed).toHaveLength(1);
      expect(listed[0]).toMatchObject({
        id: saved?.id,
        label: "Workspace OpenAI",
        providerId: "openai",
      });

      const byId = await store.getProviderKeyById(saved!.id);
      expect(byId).toMatchObject({
        id: saved?.id,
        providerId: "openai",
        workspaceId: workspace.id,
      });

      const removed = await store.deleteProviderKey(saved!.id);
      expect(removed).toMatchObject({
        id: saved?.id,
        providerId: "openai",
      });
      expect(await store.getProviderKeyById(saved!.id)).toBeNull();
      expect(await store.listProviderKeys(workspace.id)).toEqual([]);
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db chat sessions", () => {
  it("persists thread-local provider, model, and conversation mode updates", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-chat-sessions-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const owner = await store.registerUser({
        email: "chat-owner@example.com",
        name: "Chat Owner",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Chat Workspace",
        ownerUserId: owner.id,
      });

      const session = await store.createChatSession({
        conversationMode: "planning",
        modelId: "mock/ship-fast",
        providerId: "mock",
        title: "Mobile lane",
        workspaceId: workspace.id,
      });

      const updated = await store.updateChatSession(session.id, {
        conversationMode: "fast",
        modelId: "openai/gpt-5.4",
        providerId: "openai",
      });

      expect(updated).toMatchObject({
        conversationMode: "fast",
        modelId: "openai/gpt-5.4",
        providerId: "openai",
      });
      expect(await store.getChatSession(session.id)).toMatchObject({
        conversationMode: "fast",
        modelId: "openai/gpt-5.4",
        providerId: "openai",
      });
    } finally {
      await store.close();
    }
  });

  it("returns a compact recent chat history window and the full message count", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-chat-history-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const owner = await store.registerUser({
        email: "chat-history@example.com",
        name: "Chat History",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "History Workspace",
        ownerUserId: owner.id,
      });
      const session = await store.createChatSession({
        conversationMode: "planning",
        modelId: "mock/ship-fast",
        providerId: "mock",
        title: "History lane",
        workspaceId: workspace.id,
      });

      await store.createMessage(session.id, "user", "Message 1");
      await store.createMessage(session.id, "assistant", "Message 2");
      await store.createMessage(session.id, "user", "Message 3");

      await expect(store.countChatMessages(session.id)).resolves.toBe(3);
      await expect(store.listRecentChatMessages(session.id, 2)).resolves.toEqual([
        expect.objectContaining({ content: "Message 2", role: "assistant" }),
        expect.objectContaining({ content: "Message 3", role: "user" }),
      ]);
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db usage aggregation", () => {
  it("excludes reversed estimates from daily summary and scopes entry listing by day", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-usage-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "usage-owner@example.com",
        name: "Usage Owner",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Usage Workspace",
        ownerUserId: user.id,
      });

      const reversedEntry = await store.createUsageEntry({
        category: "run",
        estimateCostCents: 20,
        estimateTokens: 80,
        userId: user.id,
        workspaceId: workspace.id,
      });
      await store.settleUsageEntry(reversedEntry.id, 0, 0, "reversed", {
        settlementSource: "canceled",
      });

      await store.createUsageEntry({
        category: "chat",
        estimateCostCents: 30,
        estimateTokens: 120,
        userId: user.id,
        workspaceId: workspace.id,
      });

      const adapter = (store as unknown as { db: { query: (sql: string, values?: unknown[]) => Promise<unknown> } }).db;
      await adapter.query(
        `insert into usage_entries (
          id, workspace_id, user_id, job_id, provider_id, model_id, category,
          estimate_tokens, actual_tokens, estimate_cost_cents, actual_cost_cents, status, metadata, created_at
        ) values (
          $1, $2, $3, null, null, null, $4,
          $5, $6, $7, $8, $9, $10::jsonb, $11
        )`,
        [
          "usage_yesterday",
          workspace.id,
          user.id,
          "chat",
          90,
          90,
          15,
          15,
          "settled",
          JSON.stringify({ settlementSource: "provider_reported" }),
          `${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}T12:00:00.000Z`,
        ],
      );

      const summary = await store.getUsageSummary(workspace.id);
      const todayEntries = await store.listUsageEntries(workspace.id, 100);
      const yesterdayEntries = await store.listUsageEntries(
        workspace.id,
        100,
        new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      );

      expect(summary).toMatchObject({
        estimatedCostCents: 30,
        estimatedTokens: 120,
        pendingEntryCount: 1,
        pendingEstimatedCostCents: 30,
        pendingEstimatedTokens: 120,
        settledEntryCount: 0,
      });
      expect(todayEntries.some((entry) => entry.id === reversedEntry.id)).toBe(true);
      expect(todayEntries.some((entry) => entry.id === "usage_yesterday")).toBe(false);
      expect(yesterdayEntries.some((entry) => entry.id === "usage_yesterday")).toBe(true);
    } finally {
      await store.close();
    }
  });

  it("links usage entries to jobs and keeps the first terminal settlement outcome", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-usage-attach-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "usage-link@example.com",
        name: "Usage Linker",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Usage Link Workspace",
        ownerUserId: user.id,
      });

      const entry = await store.createUsageEntry({
        category: "run",
        estimateCostCents: 3,
        estimateTokens: 120,
        metadata: {
          settlementSource: "execution_measured",
        },
        userId: user.id,
        workspaceId: workspace.id,
      });
      await store.attachUsageEntryToJob(entry.id, "job_123");

      await store.settleUsageEntry(entry.id, 120, 4, "settled", {
        meterKind: "terminal_wall_time",
        pricingVersion: "2026-04-01",
      });
      await store.settleUsageEntry(entry.id, 0, 0, "reversed", {
        settlementSource: "canceled",
      });

      const [storedEntry] = await store.listUsageEntries(workspace.id, 10);
      const summary = await store.getUsageSummary(workspace.id);

      expect(storedEntry).toMatchObject({
        actualCostCents: 4,
        actualTokens: 120,
        jobId: "job_123",
        status: "settled",
      });
      expect(storedEntry.metadata).toMatchObject({
        meterKind: "terminal_wall_time",
        pricingVersion: "2026-04-01",
        settlementSource: "execution_measured",
      });
      expect(summary).toMatchObject({
        pendingEntryCount: 0,
        settledCostCents: 4,
        settledEntryCount: 1,
        settledEstimateCostCents: 3,
        settledEstimateTokens: 120,
        settledTokens: 120,
      });
    } finally {
      await store.close();
    }
  });

  it("tracks managed-credit committed usage separately from BYOK chat usage", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-usage-billing-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "billing-usage@example.com",
        name: "Billing Usage",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        managedCreditBalanceCents: 5000,
        name: "Billing Workspace",
        ownerUserId: user.id,
        planId: "pilot_managed",
      });

      const pendingManaged = await store.createUsageEntry({
        category: "chat",
        estimateCostCents: 100,
        estimateTokens: 400,
        metadata: {
          credentialSource: "environment_managed",
        },
        userId: user.id,
        workspaceId: workspace.id,
      });
      const settledManaged = await store.createUsageEntry({
        category: "chat",
        estimateCostCents: 80,
        estimateTokens: 320,
        metadata: {
          credentialSource: "environment_managed",
        },
        userId: user.id,
        workspaceId: workspace.id,
      });
      await store.settleUsageEntry(settledManaged.id, 320, 75, "settled", {
        credentialSource: "environment_managed",
        settlementSource: "provider_reported",
      });
      await store.createUsageEntry({
        category: "chat",
        estimateCostCents: 50,
        estimateTokens: 200,
        metadata: {
          credentialSource: "workspace_byok",
        },
        userId: user.id,
        workspaceId: workspace.id,
      });

      const summary = await store.getUsageSummary(workspace.id);

      expect(summary).toMatchObject({
        billingStatus: "active",
        managedCreditBalanceCents: 5000,
        managedCreditCommittedCents: 175,
        planId: "pilot_managed",
      });
      expect(pendingManaged.id).toContain("usage_");
    } finally {
      await store.close();
    }
  });
});

describe("@flaude/db event streams", () => {
  it("keeps event sequences monotonic and replays them in order", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-events-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "events@example.com",
        name: "Events",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Events Workspace",
        ownerUserId: user.id,
      });
      const job = await store.createJob({
        idempotencyKey: "events-job-1",
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      const first = await store.appendEvent({
        auditContext: {
          correlationId: "corr_events_1",
          chatSessionId: null,
          jobId: job.id,
          policy: {},
          projectId: null,
          requestId: "req_events_1",
          runtime: {
            adapterKind: "local_process",
          },
          terminalSessionId: null,
          usageEntryId: null,
          userId: user.id,
        },
        entityId: job.id,
        entityType: "job",
        eventType: "job.started",
        payload: { phase: "started" },
        workspaceId: workspace.id,
      });
      const second = await store.appendEvent({
        entityId: job.id,
        entityType: "job",
        eventType: "job.updated",
        payload: { phase: "updated" },
        workspaceId: workspace.id,
      });
      const third = await store.appendEvent({
        entityId: job.id,
        entityType: "job",
        eventType: "job.completed",
        payload: { phase: "completed" },
        workspaceId: workspace.id,
      });

      const ordered = await store.listEvents("job", job.id);
      expect(ordered.map((event) => event.seq)).toEqual([first.seq, second.seq, third.seq]);
      expect(ordered.map((event) => event.eventType)).toEqual([
        "job.started",
        "job.updated",
        "job.completed",
      ]);
      expect(ordered[0]?.auditContext).toMatchObject({
        correlationId: "corr_events_1",
        jobId: job.id,
        requestId: "req_events_1",
        runtime: {
          adapterKind: "local_process",
        },
        userId: user.id,
      });

      const replay = await store.listEvents("job", job.id, first.seq);
      expect(replay.map((event) => event.eventType)).toEqual(["job.updated", "job.completed"]);
    } finally {
      await store.close();
    }
  });

  it("retries concurrent event appends and preserves a complete ordered stream", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-events-concurrency-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "events-concurrency@example.com",
        name: "Events Concurrency",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Events Workspace",
        ownerUserId: user.id,
      });
      const job = await store.createJob({
        idempotencyKey: "events-job-concurrency-1",
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      await Promise.all(
        Array.from({ length: 12 }, (_, index) =>
          store.appendEvent({
            auditContext: {
              correlationId: "corr_events_concurrent",
              chatSessionId: null,
              jobId: job.id,
              policy: {},
              projectId: null,
              requestId: `req_events_${index}`,
              runtime: {},
              terminalSessionId: null,
              usageEntryId: null,
              userId: user.id,
            },
            entityId: job.id,
            entityType: "job",
            eventType: "run.log",
            payload: { line: `line-${index}` },
            workspaceId: workspace.id,
          }),
        ),
      );

      const ordered = await store.listEvents("job", job.id);
      expect(ordered).toHaveLength(12);
      expect(ordered.map((event) => event.seq)).toEqual(Array.from({ length: 12 }, (_, index) => index));
      expect(
        new Set(ordered.map((event) => (event.payload as { line?: string }).line).filter((value): value is string => typeof value === "string"))
          .size,
      ).toBe(12);
      expect(
        new Set(
          ordered
            .map((event) => event.auditContext.requestId)
            .filter((value): value is string => typeof value === "string"),
        ).size,
      ).toBe(12);
    } finally {
      await store.close();
    }
  });

  it("lists workspace-scoped audit events with bounded newest-first filters", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-db-workspace-events-"));
    tempRoots.push(root);
    const store = await FlaudeStore.create(join(root, "db"));

    try {
      const user = await store.registerUser({
        email: "workspace-events@example.com",
        name: "Workspace Events",
        passwordHash: "password-hash",
      });
      const workspace = await store.createWorkspace({
        name: "Workspace Events",
        ownerUserId: user.id,
      });
      const project = await store.createProject({
        name: "Audit Project",
        type: "website",
        workspaceId: workspace.id,
      });
      const job = await store.createJob({
        idempotencyKey: "workspace-events-job-1",
        projectId: project.id,
        requestedBy: user.id,
        type: "sandbox_command",
        workspaceId: workspace.id,
      });

      const started = await store.appendEvent({
        auditContext: {
          correlationId: "corr_workspace_events",
          chatSessionId: null,
          jobId: job.id,
          policy: {},
          projectId: project.id,
          requestId: "req_workspace_events_started",
          runtime: {},
          terminalSessionId: "terminal_workspace_events",
          usageEntryId: null,
          userId: user.id,
        },
        entityId: job.id,
        entityType: "job",
        eventType: "job.started",
        payload: { attemptCount: 1 },
        workspaceId: workspace.id,
      });
      const output = await store.appendEvent({
        auditContext: {
          correlationId: "corr_workspace_events",
          chatSessionId: null,
          jobId: job.id,
          policy: {},
          projectId: project.id,
          requestId: "req_workspace_events_output",
          runtime: {},
          terminalSessionId: "terminal_workspace_events",
          usageEntryId: null,
          userId: user.id,
        },
        entityId: "terminal_workspace_events",
        entityType: "terminal_session",
        eventType: "terminal.output",
        payload: { line: "hello" },
        workspaceId: workspace.id,
      });
      const finished = await store.appendEvent({
        auditContext: {
          correlationId: "corr_workspace_events",
          chatSessionId: null,
          jobId: job.id,
          policy: {},
          projectId: project.id,
          requestId: "req_workspace_events_finished",
          runtime: {},
          terminalSessionId: "terminal_workspace_events",
          usageEntryId: null,
          userId: user.id,
        },
        entityId: "terminal_workspace_events",
        entityType: "terminal_session",
        eventType: "terminal.command_finished",
        payload: { jobId: job.id, status: "succeeded" },
        workspaceId: workspace.id,
      });

      const bounded = await store.listWorkspaceEvents(workspace.id, { limit: 2 });
      expect(bounded.map((event) => event.id)).toEqual([finished.id, output.id]);

      const byTerminal = await store.listWorkspaceEvents(workspace.id, {
        limit: 10,
        terminalSessionId: "terminal_workspace_events",
      });
      expect(byTerminal.map((event) => event.id)).toEqual([finished.id, output.id, started.id]);

      const byRequest = await store.listWorkspaceEvents(workspace.id, {
        limit: 10,
        requestId: "req_workspace_events_finished",
      });
      expect(byRequest.map((event) => event.id)).toEqual([finished.id]);

      const afterCursor = await store.listWorkspaceEvents(workspace.id, {
        cursor: finished.createdAt,
        limit: 10,
      });
      expect(afterCursor.map((event) => event.id)).toEqual([output.id, started.id]);

      const byEntity = await store.listWorkspaceEvents(workspace.id, {
        entityType: "job",
        eventType: "job.started",
        limit: 10,
      });
      expect(byEntity.map((event) => event.id)).toEqual([started.id]);
    } finally {
      await store.close();
    }
  });
});
