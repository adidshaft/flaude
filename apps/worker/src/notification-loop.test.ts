import { describe, expect, it, vi } from "vitest";
import type { NotificationDeliveryClaim, NotificationDeliveryAttempt } from "@flaude/contracts";
import { encryptSecret } from "@flaude/security";
import {
  processNotificationDeliveryClaim,
  processReceiptPendingNotificationDeliveries,
  type NotificationDeliveryLoopConfig,
} from "./notification-loop";

function makeClaim(overrides?: {
  attempt?: NotificationDeliveryAttempt;
  deviceId?: string;
  token?: string;
}) {
  const deviceId = overrides?.deviceId ?? "device_1";
  const token = overrides?.token ?? "ExponentPushToken[token123]";

  return {
    ...(overrides?.attempt ? { attempt: overrides.attempt } : {}),
    delivery: {
      attemptCount: 1,
      createdAt: "2026-03-30T00:00:00.000Z",
      deliveredAt: null,
      deviceId,
      id: "delivery_1",
      lastAttemptAt: "2026-03-30T00:00:00.000Z",
      lastError: null,
      lastResponse: {},
      notificationId: "notification_1",
      skippedAt: null,
      status: overrides?.attempt ? "receipt_pending" : "processing",
      updatedAt: "2026-03-30T00:00:00.000Z",
      userId: "user_1",
      workspaceId: "workspace_1",
    },
    device: {
      appVersion: "1.0.0",
      createdAt: "2026-03-30T00:00:00.000Z",
      deviceId,
      id: "device_row_1",
      lastSeenAt: "2026-03-30T00:00:00.000Z",
      locale: "en-US",
      platform: "ios",
      pushTokenCiphertext: encryptSecret(token, "test-secret"),
      pushTokenHint: "ExpoPu...0123",
      revokedAt: null,
      updatedAt: "2026-03-30T00:00:00.000Z",
      userId: "user_1",
      workspaceId: "workspace_1",
    },
    notification: {
      body: "Build complete.",
      createdAt: "2026-03-30T00:00:00.000Z",
      entityId: "job_1",
      entityType: "job",
      id: "notification_1",
      kind: "job",
      payload: {},
      readAt: null,
      title: "Build complete",
      userId: "user_1",
      workspaceId: "workspace_1",
    },
  } satisfies NotificationDeliveryClaim;
}

function makeConfig(overrides?: Partial<NotificationDeliveryLoopConfig>) {
  const finishNotificationDeliveryAttempt = vi.fn().mockResolvedValue(null);
  const revokeNotificationDevice = vi.fn().mockResolvedValue(undefined);
  const startNotificationDeliveryAttempt = vi.fn().mockResolvedValue({ id: "attempt_1" });

  return {
    config: {
      encryptionSecret: "test-secret",
      pushClient: {
        fetchReceipts: vi.fn().mockResolvedValue({}),
        sendNotification: vi.fn().mockResolvedValue({
          requestId: "ticket_123",
          response: {
            data: [{ id: "ticket_123", status: "ok" }],
          },
          status: "receipt_pending",
        }),
      },
      store: {
        claimPendingNotificationDeliveries: vi.fn().mockResolvedValue([]),
        claimReceiptPendingNotificationDeliveries: vi.fn().mockResolvedValue([]),
        finishNotificationDeliveryAttempt,
        revokeNotificationDevice,
        startNotificationDeliveryAttempt,
      } as unknown as NotificationDeliveryLoopConfig["store"],
      ...overrides,
    } satisfies NotificationDeliveryLoopConfig,
    finishNotificationDeliveryAttempt,
    revokeNotificationDevice,
    startNotificationDeliveryAttempt,
  };
}

describe("worker notification loop", () => {
  it("keeps accepted Expo sends in receipt pending state", async () => {
    const claim = makeClaim();
    const { config, finishNotificationDeliveryAttempt, startNotificationDeliveryAttempt } = makeConfig();

    await processNotificationDeliveryClaim(config, claim);

    expect(startNotificationDeliveryAttempt).toHaveBeenCalledWith({
      claim,
      provider: "expo",
    });
    expect(finishNotificationDeliveryAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: "attempt_1",
        deliveryId: claim.delivery.id,
        outcome: "receipt_pending",
        requestId: "ticket_123",
      }),
    );
  });

  it("finalizes receipt checks and revokes dead Expo devices", async () => {
    const pendingAttempt: NotificationDeliveryAttempt = {
      deliveryId: "delivery_1",
      deviceId: "device_1",
      errorMessage: null,
      finishedAt: null,
      id: "attempt_receipt_1",
      notificationId: "notification_1",
      outcome: "receipt_pending",
      provider: "expo",
      requestId: "ticket_123",
      response: {},
      startedAt: "2026-03-30T00:00:00.000Z",
      userId: "user_1",
      workspaceId: "workspace_1",
    };
    const claim = makeClaim({ attempt: pendingAttempt });
    const finishNotificationDeliveryAttempt = vi.fn().mockResolvedValue(null);
    const revokeNotificationDevice = vi.fn().mockResolvedValue(undefined);
    const { config } = makeConfig({
      pushClient: {
        fetchReceipts: vi.fn().mockResolvedValue({
          ticket_123: {
            reason: "DeviceNotRegistered",
            requestId: "ticket_123",
            response: {
              receipt: {
                details: { error: "DeviceNotRegistered" },
                status: "error",
              },
            },
            status: "skipped",
          },
        }),
        sendNotification: vi.fn(),
      },
      store: {
        claimPendingNotificationDeliveries: vi.fn().mockResolvedValue([]),
        claimReceiptPendingNotificationDeliveries: vi.fn().mockResolvedValue([claim]),
        finishNotificationDeliveryAttempt,
        revokeNotificationDevice,
        startNotificationDeliveryAttempt: vi.fn(),
      } as unknown as NotificationDeliveryLoopConfig["store"],
    });

    const processed = await processReceiptPendingNotificationDeliveries(config);

    expect(processed).toBe(true);
    expect(finishNotificationDeliveryAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: pendingAttempt.id,
        errorMessage: "DeviceNotRegistered",
        outcome: "skipped",
        requestId: "ticket_123",
      }),
    );
    expect(revokeNotificationDevice).toHaveBeenCalledWith("user_1", "device_1");
  });
});
