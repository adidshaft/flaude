import { resolve } from "node:path";
import type { ArtifactStoreConfig } from "@flaude/storage";
import { providerIdSchema, type ProviderId } from "@flaude/contracts";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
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
  FLAUDE_APPLE_SIGN_IN_AUDIENCE: z.string().optional(),
  FLAUDE_APPLE_SIGN_IN_JWKS_URL: z.string().url().default("https://appleid.apple.com/auth/keys"),
  FLAUDE_GOOGLE_SIGN_IN_AUDIENCES: z.string().optional(),
  FLAUDE_GOOGLE_SIGN_IN_JWKS_URL: z.string().url().default("https://www.googleapis.com/oauth2/v3/certs"),
  FLAUDE_ENABLE_EMBEDDED_WORKER: z.enum(["true", "false"]).default("true"),
  FLAUDE_API_USE_VPC_CONNECTOR: z.enum(["true", "false"]).default("false"),
  FLAUDE_API_VPC_EGRESS: z.enum(["private-ranges-only", "all-traffic", "none"]).default("none"),
  FLAUDE_WORKER_USE_VPC_CONNECTOR: z.enum(["true", "false"]).default("false"),
  FLAUDE_WORKER_VPC_EGRESS: z.enum(["private-ranges-only", "all-traffic", "none"]).default("none"),
  FLAUDE_ENABLE_CLOUD_NAT: z.enum(["true", "false"]).default("false"),
  FLAUDE_DEPLOY_IMAGE_REFERENCE_MODE: z.enum(["digest", "tag", "unknown"]).default("unknown"),
  FLAUDE_EXECUTION_ADAPTER_KIND: z.enum(["local_process", "managed_vendor"]).default("local_process"),
  FLAUDE_SANDBOX_SERVICE_URL: z.string().url().optional(),
  FLAUDE_SANDBOX_SHARED_SECRET: z.string().min(16).optional(),
  FLAUDE_SANDBOX_IDENTITY_AUDIENCE: z.string().url().optional(),
  FLAUDE_SANDBOX_ALLOWLIST_EGRESS: z.enum(["true", "false"]).default("false"),
  FLAUDE_SANDBOX_EXECUTOR_KIND: z.enum(["local_process", "managed_vendor"]).default("local_process"),
});

export type AppConfig = ReturnType<typeof loadConfig>;

function getWorkspaceRoot(env: NodeJS.ProcessEnv) {
  return env.PWD?.trim() || env.INIT_CWD?.trim() || process.cwd();
}

function resolveWorkspacePath(env: NodeJS.ProcessEnv, value: string) {
  return resolve(getWorkspaceRoot(env), value);
}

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

function parseAudienceList(value?: string) {
  if (typeof value !== "string") {
    return [];
  }

  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.parse(env);
  const storageRoot = resolveWorkspacePath(env, parsed.FLAUDE_STORAGE_ROOT);
  const dbUrl = parsed.FLAUDE_DB_URL.includes("://")
    ? parsed.FLAUDE_DB_URL
    : resolveWorkspacePath(env, parsed.FLAUDE_DB_URL.replace(/^file:/, ""));
  const artifactStoreConfig: ArtifactStoreConfig =
    parsed.FLAUDE_ARTIFACT_STORE === "gcs"
      ? {
          bucket: parsed.FLAUDE_GCS_BUCKET ?? "",
          mode: "gcs",
          prefix: parsed.FLAUDE_GCS_PREFIX,
          projectId: parsed.FLAUDE_GCP_PROJECT_ID,
        }
      : {
          localRoot: resolve(storageRoot, "artifacts-store"),
          mode: "local",
        };

  if (artifactStoreConfig.mode === "gcs" && !artifactStoreConfig.bucket) {
    throw new Error("FLAUDE_GCS_BUCKET is required when FLAUDE_ARTIFACT_STORE=gcs.");
  }

  return {
    artifactStoreConfig,
    dbConnectivityMode: parsed.FLAUDE_DB_CONNECTIVITY_MODE,
    dbUrl,
    enableEmbeddedWorker: parsed.FLAUDE_ENABLE_EMBEDDED_WORKER === "true",
    authConfig: {
      appleAudience: parsed.FLAUDE_APPLE_SIGN_IN_AUDIENCE?.trim() || null,
      appleJwksUrl: parsed.FLAUDE_APPLE_SIGN_IN_JWKS_URL,
      googleAudiences: parseAudienceList(parsed.FLAUDE_GOOGLE_SIGN_IN_AUDIENCES),
      googleJwksUrl: parsed.FLAUDE_GOOGLE_SIGN_IN_JWKS_URL,
    },
    executionConfig: {
      adapterKind: parsed.FLAUDE_EXECUTION_ADAPTER_KIND,
      managedVendor:
        parsed.FLAUDE_SANDBOX_SERVICE_URL && parsed.FLAUDE_SANDBOX_SHARED_SECRET
          ? {
              allowlistEgressSupported: parsed.FLAUDE_SANDBOX_ALLOWLIST_EGRESS === "true",
              executorKind: parsed.FLAUDE_SANDBOX_EXECUTOR_KIND,
              identityTokenAudience: parsed.FLAUDE_SANDBOX_IDENTITY_AUDIENCE,
              serviceUrl: parsed.FLAUDE_SANDBOX_SERVICE_URL,
              sharedSecret: parsed.FLAUDE_SANDBOX_SHARED_SECRET,
            }
          : undefined,
      storageRoot,
    },
    host: parsed.HOST,
    jwtSecret: parsed.FLAUDE_JWT_SECRET,
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    providerConfig: {
      anthropicApiKey: parsed.FLAUDE_ANTHROPIC_API_KEY,
      forceMock: parsed.FLAUDE_PROVIDER_MODE === "mock",
      googleApiKey: parsed.FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY,
      liveProviderAllowlist: parseLiveProviderAllowlist(parsed.FLAUDE_LIVE_PROVIDER_ALLOWLIST),
      openaiApiKey: parsed.FLAUDE_OPENAI_API_KEY,
    },
    deploymentPosture: {
      apiUseVpcConnector: parsed.FLAUDE_API_USE_VPC_CONNECTOR === "true",
      apiVpcEgress: parsed.FLAUDE_API_VPC_EGRESS,
      cloudNatEnabled: parsed.FLAUDE_ENABLE_CLOUD_NAT === "true",
      imageReferenceMode: parsed.FLAUDE_DEPLOY_IMAGE_REFERENCE_MODE,
      workerUseVpcConnector: parsed.FLAUDE_WORKER_USE_VPC_CONNECTOR === "true",
      workerVpcEgress: parsed.FLAUDE_WORKER_VPC_EGRESS,
    },
    storageRoot,
  };
}
