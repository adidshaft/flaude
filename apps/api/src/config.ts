import { resolve } from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  FLAUDE_DB_URL: z.string().default("./data/flaude-db"),
  FLAUDE_JWT_SECRET: z.string().min(16).default("change-me-change-me"),
  FLAUDE_STORAGE_ROOT: z.string().default("./data/storage"),
  FLAUDE_PROVIDER_MODE: z.enum(["mock", "live"]).default("mock"),
  FLAUDE_OPENAI_API_KEY: z.string().optional(),
  FLAUDE_ANTHROPIC_API_KEY: z.string().optional(),
  FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
  FLAUDE_ENABLE_EMBEDDED_WORKER: z.enum(["true", "false"]).default("true"),
});

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.parse(env);
  return {
    dbPath: resolve(parsed.FLAUDE_DB_URL.replace(/^file:/, "")),
    enableEmbeddedWorker: parsed.FLAUDE_ENABLE_EMBEDDED_WORKER === "true",
    host: parsed.HOST,
    jwtSecret: parsed.FLAUDE_JWT_SECRET,
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    providerConfig: {
      anthropicApiKey: parsed.FLAUDE_ANTHROPIC_API_KEY,
      forceMock: parsed.FLAUDE_PROVIDER_MODE === "mock",
      googleApiKey: parsed.FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY,
      openaiApiKey: parsed.FLAUDE_OPENAI_API_KEY,
    },
    storageRoot: resolve(parsed.FLAUDE_STORAGE_ROOT),
  };
}
