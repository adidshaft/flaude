import { resolve } from "node:path";
import { z } from "zod";
import { createSandboxService } from "./service.js";

const envSchema = z.object({
  FLAUDE_SANDBOX_ALLOWLIST_EGRESS: z.enum(["true", "false"]).default("false"),
  FLAUDE_SANDBOX_EXECUTOR_KIND: z.enum(["local_process", "managed_vendor"]).default("local_process"),
  FLAUDE_SANDBOX_VERCEL_PROJECT_ID: z.string().optional(),
  FLAUDE_SANDBOX_VERCEL_RUNTIME: z.string().optional(),
  FLAUDE_SANDBOX_VERCEL_TEAM_ID: z.string().optional(),
  FLAUDE_SANDBOX_VERCEL_TIMEOUT_MS: z.coerce.number().int().positive().optional(),
  FLAUDE_SANDBOX_VERCEL_TOKEN: z.string().optional(),
  FLAUDE_SANDBOX_VERCEL_VCPUS: z.coerce.number().int().positive().optional(),
  FLAUDE_SANDBOX_SHARED_SECRET: z.string().min(16),
  FLAUDE_STORAGE_ROOT: z.string().default("./data/storage"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(8080),
});

const env = envSchema.parse(process.env);
const workspaceRoot = process.env.PWD?.trim() || process.env.INIT_CWD?.trim() || process.cwd();
const resolveWorkspacePath = (value: string) => resolve(workspaceRoot, value);

const service = await createSandboxService({
  allowlistEgressSupported: env.FLAUDE_SANDBOX_ALLOWLIST_EGRESS === "true",
  executionConfig: {
    adapterKind: env.FLAUDE_SANDBOX_EXECUTOR_KIND,
    storageRoot: resolveWorkspacePath(env.FLAUDE_STORAGE_ROOT),
  },
  executorKind: env.FLAUDE_SANDBOX_EXECUTOR_KIND,
  host: env.HOST,
  port: env.PORT,
  sharedSecret: env.FLAUDE_SANDBOX_SHARED_SECRET,
  vercelSandbox:
    env.FLAUDE_SANDBOX_VERCEL_TOKEN &&
    env.FLAUDE_SANDBOX_VERCEL_TEAM_ID &&
    env.FLAUDE_SANDBOX_VERCEL_PROJECT_ID
      ? {
          projectId: env.FLAUDE_SANDBOX_VERCEL_PROJECT_ID,
          runtime: env.FLAUDE_SANDBOX_VERCEL_RUNTIME,
          teamId: env.FLAUDE_SANDBOX_VERCEL_TEAM_ID,
          timeoutMs: env.FLAUDE_SANDBOX_VERCEL_TIMEOUT_MS,
          token: env.FLAUDE_SANDBOX_VERCEL_TOKEN,
          vcpus: env.FLAUDE_SANDBOX_VERCEL_VCPUS,
        }
      : undefined,
});

await service.listen();

let shuttingDown = false;

const shutdown = async (signal: string) => {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`Flaude sandbox shutting down after ${signal}.`);
  await service.close();
};

process.on("SIGINT", () => {
  void shutdown("SIGINT").finally(() => process.exit(0));
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM").finally(() => process.exit(0));
});

console.log(`Flaude sandbox service started on ${env.HOST}:${env.PORT}.`);
