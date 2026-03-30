import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { FlaudeStore } from "@flaude/db";
import { startWorkerLoop } from "@flaude/orchestrator";

const envSchema = z.object({
  FLAUDE_DB_URL: z.string().default("./data/flaude-db"),
  FLAUDE_JWT_SECRET: z.string().min(16).default("change-me-change-me"),
  FLAUDE_STORAGE_ROOT: z.string().default("./data/storage"),
  FLAUDE_PROVIDER_MODE: z.enum(["mock", "live"]).default("mock"),
  FLAUDE_OPENAI_API_KEY: z.string().optional(),
  FLAUDE_ANTHROPIC_API_KEY: z.string().optional(),
  FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
});

const env = envSchema.parse(process.env);
const store = await FlaudeStore.create(resolve(env.FLAUDE_DB_URL.replace(/^file:/, "")));
await mkdir(resolve(env.FLAUDE_STORAGE_ROOT), { recursive: true });

startWorkerLoop({
  encryptionSecret: env.FLAUDE_JWT_SECRET,
  executionConfig: {
    storageRoot: resolve(env.FLAUDE_STORAGE_ROOT),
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

console.log("Flaude worker loop started.");
