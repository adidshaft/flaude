import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { buildServer } from "./server.js";

export type TestServer = Awaited<ReturnType<typeof buildServer>>;

const createdServers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(createdServers.splice(0).map((server) => server.close()));
});

export async function createTestServer() {
  const dbPath = await mkdtemp(join(tmpdir(), "flaude-db-"));
  const storageRoot = await mkdtemp(join(tmpdir(), "flaude-storage-"));
  const app = await buildServer({
    artifactStoreConfig: {
      localRoot: join(storageRoot, "artifacts-store"),
      mode: "local",
    },
    dbUrl: dbPath,
    enableEmbeddedWorker: true,
    executionConfig: {
      adapterKind: "local_process",
      storageRoot,
    },
    host: "127.0.0.1",
    jwtSecret: "test-secret-123456789",
    nodeEnv: "test",
    port: 0,
    providerConfig: {
      anthropicApiKey: undefined,
      forceMock: true,
      googleApiKey: undefined,
      openaiApiKey: undefined,
    },
    storageRoot,
  });
  createdServers.push(app);

  return app;
}

export function authHeader(accessToken: string) {
  return {
    authorization: `Bearer ${accessToken}`,
  };
}

export async function waitFor(check: () => Promise<boolean>, timeoutMs = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Condition was not met before timeout.");
}
