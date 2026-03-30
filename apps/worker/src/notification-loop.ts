import type { NotificationDeliveryClaim } from "@flaude/contracts";
import { FlaudeStore } from "@flaude/db";
import {
  fetchExpoPushReceipts,
  isExpoPushToken,
  sendExpoPushNotification,
  type ExpoPushDeliveryResult,
  type ExpoPushReceiptResult,
} from "@flaude/push";
import { decryptSecret, redactSensitiveText } from "@flaude/security";

type NotificationPushClient = {
  fetchReceipts: (requestIds: string[]) => Promise<Record<string, ExpoPushReceiptResult>>;
  sendNotification: typeof sendExpoPushNotification;
};

export type NotificationDeliveryLoopConfig = {
  encryptionSecret: string;
  pollIntervalMs?: number;
  pushClient?: NotificationPushClient;
  store: FlaudeStore;
};

const defaultPushClient: NotificationPushClient = {
  fetchReceipts: fetchExpoPushReceipts,
  sendNotification: sendExpoPushNotification,
};

function getPushClient(config: NotificationDeliveryLoopConfig) {
  return config.pushClient ?? defaultPushClient;
}

function getDeliveryErrorMessage(result: ExpoPushDeliveryResult | ExpoPushReceiptResult) {
  if (result.status === "failed") {
    return result.error;
  }
  if (result.status === "skipped") {
    return result.reason;
  }
  if (result.status === "receipt_pending" && "error" in result && typeof result.error === "string") {
    return result.error;
  }
  return null;
}

async function maybeRevokeDevice(config: NotificationDeliveryLoopConfig, claim: NotificationDeliveryClaim, reason: string | null) {
  if (reason !== "DeviceNotRegistered") {
    return;
  }

  await config.store.revokeNotificationDevice(claim.device.userId, claim.device.deviceId);
}

export function startNotificationDeliveryLoop(config: NotificationDeliveryLoopConfig) {
  let stopped = false;
  let active = false;
  const pollIntervalMs = config.pollIntervalMs ?? 2_000;

  const tick = async () => {
    if (stopped || active) {
      return;
    }

    active = true;
    try {
      while (!stopped) {
        try {
          const processedPending = await processPendingNotificationDeliveries(config);
          const processedReceipts = await processReceiptPendingNotificationDeliveries(config);
          if (!processedPending && !processedReceipts) {
            break;
          }
        } catch (error) {
          console.error(
            "Notification delivery poller failed.",
            error instanceof Error ? redactSensitiveText(error.message) : error,
          );
          break;
        }
      }
    } finally {
      active = false;
    }

    if (!stopped) {
      setTimeout(() => {
        void tick();
      }, pollIntervalMs);
    }
  };

  void tick();

  return {
    stop: () => {
      stopped = true;
    },
  };
}

export async function processPendingNotificationDeliveries(config: NotificationDeliveryLoopConfig) {
  const claims = await config.store.claimPendingNotificationDeliveries(10);
  if (claims.length === 0) {
    return false;
  }

  for (const claim of claims) {
    try {
      await processNotificationDeliveryClaim(config, claim);
    } catch (error) {
      console.error(
        "Notification delivery attempt failed.",
        {
          deviceId: claim.device.deviceId,
          notificationId: claim.notification.id,
          reason: error instanceof Error ? redactSensitiveText(error.message) : "unknown_error",
        },
      );
    }
  }

  return true;
}

export async function processReceiptPendingNotificationDeliveries(config: NotificationDeliveryLoopConfig) {
  const claims = await config.store.claimReceiptPendingNotificationDeliveries(10);
  if (claims.length === 0) {
    return false;
  }

  const receiptRequestIds = claims.flatMap((claim) =>
    claim.attempt?.provider === "expo" && claim.attempt.requestId ? [claim.attempt.requestId] : [],
  );
  const receiptResults = await getPushClient(config).fetchReceipts(receiptRequestIds);

  for (const claim of claims) {
    const pendingAttempt = claim.attempt;
    if (!pendingAttempt?.requestId) {
      continue;
    }

    const result = receiptResults[pendingAttempt.requestId] ?? {
      requestId: pendingAttempt.requestId,
      response: {
        reason: "receipt_not_ready",
      },
      status: "receipt_pending",
    };
    const errorMessage = getDeliveryErrorMessage(result);

    await config.store.finishNotificationDeliveryAttempt({
      attemptId: pendingAttempt.id,
      deliveryAttemptCount: claim.delivery.attemptCount,
      deliveryId: claim.delivery.id,
      errorMessage,
      outcome: result.status,
      requestId: result.requestId,
      response: result.response,
    });
    await maybeRevokeDevice(config, claim, result.status === "skipped" ? result.reason : null);
  }

  return true;
}

export async function processNotificationDeliveryClaim(config: NotificationDeliveryLoopConfig, claim: NotificationDeliveryClaim) {
  if (claim.device.revokedAt || (claim.device.workspaceId && claim.device.workspaceId !== claim.notification.workspaceId)) {
    const attempt = await config.store.startNotificationDeliveryAttempt({
      claim,
      provider: "unsupported",
    });
    await config.store.finishNotificationDeliveryAttempt({
      attemptId: attempt.id,
      deliveryAttemptCount: claim.delivery.attemptCount,
      deliveryId: claim.delivery.id,
      errorMessage: claim.device.revokedAt ? "device_revoked" : "workspace_mismatch",
      outcome: "skipped",
      response: {
        reason: claim.device.revokedAt ? "device_revoked" : "workspace_mismatch",
      },
    });
    return;
  }

  let decryptedToken: string;
  try {
    decryptedToken = decryptSecret(claim.device.pushTokenCiphertext, config.encryptionSecret);
  } catch (error) {
    const attempt = await config.store.startNotificationDeliveryAttempt({
      claim,
      provider: "unsupported",
    });
    await config.store.finishNotificationDeliveryAttempt({
      attemptId: attempt.id,
      deliveryAttemptCount: claim.delivery.attemptCount,
      deliveryId: claim.delivery.id,
      errorMessage: error instanceof Error ? redactSensitiveText(error.message) : "Push token decryption failed.",
      outcome: "failed",
      response: {
        reason: "push_token_decryption_failed",
      },
    });
    return;
  }

  if (!isExpoPushToken(decryptedToken)) {
    const attempt = await config.store.startNotificationDeliveryAttempt({
      claim,
      provider: "unsupported",
    });
    await config.store.finishNotificationDeliveryAttempt({
      attemptId: attempt.id,
      deliveryAttemptCount: claim.delivery.attemptCount,
      deliveryId: claim.delivery.id,
      errorMessage: "unsupported_push_token_format",
      outcome: "skipped",
      response: {
        reason: "unsupported_push_token_format",
        tokenHint: claim.device.pushTokenHint,
      },
    });
    return;
  }

  const attempt = await config.store.startNotificationDeliveryAttempt({
    claim,
    provider: "expo",
  });

  const result = await getPushClient(config).sendNotification({
    body: claim.notification.body,
    data: {
      entityId: claim.notification.entityId,
      entityType: claim.notification.entityType,
      notificationId: claim.notification.id,
      workspaceId: claim.notification.workspaceId,
      ...(claim.notification.payload ?? {}),
    },
    title: claim.notification.title,
    to: decryptedToken,
  });
  const errorMessage = getDeliveryErrorMessage(result);

  await config.store.finishNotificationDeliveryAttempt({
    attemptId: attempt.id,
    deliveryAttemptCount: claim.delivery.attemptCount,
    deliveryId: claim.delivery.id,
    errorMessage,
    outcome: result.status,
    requestId: result.requestId,
    response: result.response ?? {},
  });
  await maybeRevokeDevice(config, claim, result.status === "skipped" ? result.reason : null);
}
