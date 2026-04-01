import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { providerIdSchema, type ProviderId } from "@flaude/contracts";
import { createArtifactStore, type ArtifactStoreConfig } from "@flaude/storage";
import { z } from "zod";
import { FlaudeStore } from "@flaude/db";
import { startWorkerLoop } from "@flaude/orchestrator";
import { startNotificationDeliveryLoop } from "./notification-loop.js";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default("0.0.0.0"),
  FLAUDE_DB_URL: z.string().default("./data/flaude-db"),
  FLAUDE_DB_CONNECTIVITY_MODE: z.enum(["local", "connector", "private_ip"]).default("local"),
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
  FLAUDE_LIVE_PROVIDER_ALLOWLIST: z.string().optional(),
  FLAUDE_EXECUTION_ADAPTER_KIND: z.enum(["local_process", "managed_vendor"]).default("local_process"),
  FLAUDE_SANDBOX_SERVICE_URL: z.string().url().optional(),
  FLAUDE_SANDBOX_SHARED_SECRET: z.string().min(16).optional(),
  FLAUDE_SANDBOX_IDENTITY_AUDIENCE: z.string().url().optional(),
  FLAUDE_SANDBOX_ALLOWLIST_EGRESS: z.enum(["true", "false"]).default("false"),
  FLAUDE_SANDBOX_EXECUTOR_KIND: z.enum(["local_process", "managed_vendor"]).default("local_process"),
});

const env = envSchema.parse(process.env);
const workspaceRoot = process.env.PWD?.trim() || process.env.INIT_CWD?.trim() || process.cwd();
const resolveWorkspacePath = (value: string) => resolve(workspaceRoot, value);

function parseLiveProviderAllowlist(value?: string): ProviderId[] | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value
    .split(",")
    .map((providerId) => providerId.trim())
    .filter(Boolean);

  if (normalized.length === 0) {
    return [];
  }

  return normalized.map((providerId) => providerIdSchema.parse(providerId));
}

const storageRoot = resolveWorkspacePath(env.FLAUDE_STORAGE_ROOT);
const dbUrl = env.FLAUDE_DB_URL.includes("://")
  ? env.FLAUDE_DB_URL
  : resolveWorkspacePath(env.FLAUDE_DB_URL.replace(/^file:/, ""));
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

const store = await FlaudeStore.create(dbUrl);
await mkdir(storageRoot, { recursive: true });
const artifactStore = createArtifactStore(artifactStoreConfig);

const worker = startWorkerLoop({
  artifactStore,
  encryptionSecret: env.FLAUDE_JWT_SECRET,
  executionConfig: {
    adapterKind: env.FLAUDE_EXECUTION_ADAPTER_KIND,
    managedVendor:
      env.FLAUDE_SANDBOX_SERVICE_URL && env.FLAUDE_SANDBOX_SHARED_SECRET
        ? {
            allowlistEgressSupported: env.FLAUDE_SANDBOX_ALLOWLIST_EGRESS === "true",
            executorKind: env.FLAUDE_SANDBOX_EXECUTOR_KIND,
            identityTokenAudience: env.FLAUDE_SANDBOX_IDENTITY_AUDIENCE,
            serviceUrl: env.FLAUDE_SANDBOX_SERVICE_URL,
            sharedSecret: env.FLAUDE_SANDBOX_SHARED_SECRET,
          }
        : undefined,
    storageRoot,
  },
  previewBasePath: "/v1",
  runtimeConfig: {
    anthropicApiKey: env.FLAUDE_ANTHROPIC_API_KEY,
    forceMock: env.FLAUDE_PROVIDER_MODE === "mock",
    googleApiKey: env.FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY,
    liveProviderAllowlist: parseLiveProviderAllowlist(env.FLAUDE_LIVE_PROVIDER_ALLOWLIST),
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
    response.end(
      JSON.stringify({
        artifactStore: artifactStoreConfig.mode,
        database: {
          connectivityMode: env.FLAUDE_DB_CONNECTIVITY_MODE,
          driver: env.FLAUDE_DB_CONNECTIVITY_MODE === "local" ? "pglite" : "postgres",
          remote: env.FLAUDE_DB_CONNECTIVITY_MODE !== "local",
        },
        execution: {
          adapterKind: env.FLAUDE_EXECUTION_ADAPTER_KIND,
          allowlistEgressSupported: env.FLAUDE_SANDBOX_ALLOWLIST_EGRESS === "true",
          executorKind: env.FLAUDE_SANDBOX_EXECUTOR_KIND,
          remoteServiceConfigured: Boolean(env.FLAUDE_SANDBOX_SERVICE_URL && env.FLAUDE_SANDBOX_SHARED_SECRET),
        },
        notifications: {
          receiptTracking: true,
        },
        ok: true,
        runtimeMode: env.FLAUDE_PROVIDER_MODE,
        service: "worker",
      }),
    );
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
  await worker.stop();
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
