import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createArtifactStore, type ArtifactStoreConfig } from "@flaude/storage";
import { z } from "zod";
import { FlaudeStore } from "@flaude/db";
import { startWorkerLoop } from "@flaude/orchestrator";
import { decryptSecret, redactSensitiveText } from "@flaude/security";
import type { NotificationDeliveryClaim } from "@flaude/contracts";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default("0.0.0.0"),
  FLAUDE_DB_URL: z.string().default("./data/flaude-db"),
  FLAUDE_JWT_SECRET: z.string().min(16).default("change-me-change-me"),
  FLAUDE_STORAGE_ROOT: z.string().default("./data/storage"),
  FLAUDE_ARTIFACT_STORE: z.enum(["local", "gcs"]).default("local"),
  FLAUDE_GCS_BUCKET: z.string().optional(),
  FLAUDE_GCS_PREFIX: z.string().optional(),
  FLAUDE_GCP_PROJECT_ID: z.string().optional(),
  FLAUDE_PROVIDER_MODE: z.enum(["mock", "live"]).default("mock"),
  FLAUDE_OPENAI_API_KEY: z.string().optional(),
  FLAUDE_ANTHROPIC_API_KEY: z.string().optional(),
  FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
});

const env = envSchema.parse(process.env);
const storageRoot = resolve(env.FLAUDE_STORAGE_ROOT);
const artifactStoreConfig: ArtifactStoreConfig =
  env.FLAUDE_ARTIFACT_STORE === "gcs"
    ? {
        bucket: env.FLAUDE_GCS_BUCKET ?? "",
        mode: "gcs",
        prefix: env.FLAUDE_GCS_PREFIX,
        projectId: env.FLAUDE_GCP_PROJECT_ID,
      }
    : {
        localRoot: resolve(storageRoot, "artifacts-store"),
        mode: "local",
      };

if (artifactStoreConfig.mode === "gcs" && !artifactStoreConfig.bucket) {
  throw new Error("FLAUDE_GCS_BUCKET is required when FLAUDE_ARTIFACT_STORE=gcs.");
}

const store = await FlaudeStore.create(env.FLAUDE_DB_URL);
await mkdir(storageRoot, { recursive: true });
const artifactStore = createArtifactStore(artifactStoreConfig);

const worker = startWorkerLoop({
  artifactStore,
  encryptionSecret: env.FLAUDE_JWT_SECRET,
  executionConfig: {
    storageRoot,
  },
  previewBasePath: "/v1",
  runtimeConfig: {
    anthropicApiKey: env.FLAUDE_ANTHROPIC_API_KEY,
    forceMock: env.FLAUDE_PROVIDER_MODE === "mock",
    googleApiKey: env.FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY,
    openaiApiKey: env.FLAUDE_OPENAI_API_KEY,
  },
  store,
});
const notificationWorker = startNotificationDeliveryLoop({
  encryptionSecret: env.FLAUDE_JWT_SECRET,
  store,
});

const server = createServer((request, response) => {
  if (request.url === "/healthz" || request.url === "/") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true, service: "worker" }));
    return;
  }

  response.writeHead(404, { "content-type": "application/json" });
  response.end(JSON.stringify({ error: "not_found" }));
});

await new Promise<void>((resolvePromise, reject) => {
  server.once("error", reject);
  server.listen(env.PORT, env.HOST, () => {
    resolvePromise();
  });
});

let shuttingDown = false;

const shutdown = async (signal: string) => {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`Flaude worker shutting down after ${signal}.`);
  worker.stop();
  notificationWorker.stop();
  await new Promise<void>((resolvePromise) => {
    server.close(() => resolvePromise());
  });
  await store.close();
};

process.on("SIGINT", () => {
  void shutdown("SIGINT").finally(() => process.exit(0));
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM").finally(() => process.exit(0));
});

console.log(`Flaude worker loop started on ${env.HOST}:${env.PORT}.`);

type NotificationDeliveryLoopConfig = {
  encryptionSecret: string;
  pollIntervalMs?: number;
  store: FlaudeStore;
};

type ExpoPushTicket = {
  details?: {
    error?: string;
  };
  id?: string;
  message?: string;
  status?: string;
};

type ExpoPushResponse = {
  data?: ExpoPushTicket[];
};

function isExpoPushToken(value: string) {
  return /^(ExponentPushToken|ExpoPushToken)\[[^\]\s]+\]$/.test(value.trim());
}

function startNotificationDeliveryLoop(config: NotificationDeliveryLoopConfig) {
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
          const processed = await processPendingNotificationDeliveries(config);
          if (!processed) {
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

async function processPendingNotificationDeliveries(config: NotificationDeliveryLoopConfig) {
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

async function processNotificationDeliveryClaim(config: NotificationDeliveryLoopConfig, claim: NotificationDeliveryClaim) {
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

  const result = await sendExpoPushNotification({
    body: claim.notification.body,
    token: decryptedToken,
    title: claim.notification.title,
    data: {
      entityId: claim.notification.entityId,
      entityType: claim.notification.entityType,
      notificationId: claim.notification.id,
      workspaceId: claim.notification.workspaceId,
      ...(claim.notification.payload ?? {}),
    },
  });

  let errorMessage: string | null = null;
  if (result.status === "failed") {
    errorMessage = result.error;
  } else if (result.status === "skipped") {
    errorMessage = result.reason;
  }

  const response =
    result.status === "delivered"
      ? result.response
      : result.status === "skipped"
        ? result.response ?? {}
        : result.response ?? {};

  await config.store.finishNotificationDeliveryAttempt({
    attemptId: attempt.id,
    deliveryAttemptCount: claim.delivery.attemptCount,
    deliveryId: claim.delivery.id,
    errorMessage,
    outcome: result.status,
    requestId: result.requestId,
    response,
  });
}

async function sendExpoPushNotification(input: {
  body: string;
  data?: Record<string, unknown>;
  title: string;
  token: string;
}) {
  let response: Response;
  try {
    response = await fetch("https://exp.host/--/api/v2/push/send", {
      body: JSON.stringify([
        {
          body: input.body,
          data: input.data ?? {},
          priority: "high",
          title: input.title,
          to: input.token,
        },
      ]),
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Expo push request failed.",
      requestId: null,
      status: "failed" as const,
    };
  }

  const requestId = response.headers.get("x-request-id") ?? response.headers.get("expo-request-id") ?? null;
  const payload = (await response.json().catch(() => ({}))) as ExpoPushResponse;
  const ticket = payload.data?.[0] ?? {};
  const ticketError = ticket.details?.error ?? null;

  if (!response.ok) {
    return {
      error: ticket.message ?? `Expo push request failed with status ${response.status}.`,
      requestId: ticket.id ?? requestId,
      response: payload,
      status: "failed" as const,
    };
  }

  if (ticket.status === "ok") {
    return {
      requestId: ticket.id ?? requestId,
      response: payload,
      status: "delivered" as const,
    };
  }

  if (ticketError === "DeviceNotRegistered" || ticketError === "InvalidCredentials") {
    return {
      reason: ticketError,
      requestId: ticket.id ?? requestId,
      response: payload,
      status: "skipped" as const,
    };
  }

  return {
    error: ticket.message ?? ticketError ?? "Expo push delivery was rejected.",
    requestId: ticket.id ?? requestId,
    response: payload,
    status: "failed" as const,
  };
}
