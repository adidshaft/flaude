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
  });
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

      const bounded = await store.listRiskEvents(workspace.id, { limit: 1 });
      expect(bounded).toHaveLength(1);
      expect([first.id, second.id]).toContain(bounded[0]?.id);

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

      const history = await store.listRiskEvents(workspace.id, { limit: 10 });
      expect(history.find((event) => event.id === first.id)).toMatchObject({
        status: "resolved",
      });
      expect(history.find((event) => event.id === second.id)).toMatchObject({
        status: "open",
      });

      const activeOnly = await store.listRiskEvents(workspace.id, {
        limit: 10,
        status: "active",
      });
      expect(activeOnly.map((event) => event.id)).toEqual([second.id]);

      const resolvedOnly = await store.listRiskEvents(workspace.id, {
        limit: 10,
        status: "resolved",
      });
      expect(resolvedOnly.map((event) => event.id)).toEqual([first.id]);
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
