import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import type { AppConfig } from "./config.js";
import { buildServer } from "./server.js";

export type TestServer = Awaited<ReturnType<typeof buildServer>>;

const createdServers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(createdServers.splice(0).map((server) => server.close()));
});

export async function createTestServer(overrides?: Partial<AppConfig>) {
  const dbPath = await mkdtemp(join(tmpdir(), "flaude-db-"));
  const storageRoot = await mkdtemp(join(tmpdir(), "flaude-storage-"));
  const baseConfig: AppConfig = {
    artifactStoreConfig: {
      localRoot: join(storageRoot, "artifacts-store"),
      mode: "local",
    },
    dbConnectivityMode: "local",
    dbUrl: dbPath,
    enableEmbeddedWorker: true,
    authConfig: {
      appleAudience: null,
      appleJwksUrl: "https://appleid.apple.com/auth/keys",
      googleAudiences: [],
      googleJwksUrl: "https://www.googleapis.com/oauth2/v3/certs",
    },
    executionConfig: {
      adapterKind: "local_process",
      managedVendor: undefined,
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
      liveProviderAllowlist: undefined,
      openaiApiKey: undefined,
    },
    deploymentPosture: {
      apiUseVpcConnector: false,
      apiVpcEgress: "none",
      cloudNatEnabled: false,
      imageReferenceMode: "unknown",
      workerUseVpcConnector: false,
      workerVpcEgress: "none",
    },
    storageRoot,
  };
  const app = await buildServer({
    ...baseConfig,
    ...overrides,
    artifactStoreConfig: overrides?.artifactStoreConfig ?? baseConfig.artifactStoreConfig,
    authConfig: {
      ...baseConfig.authConfig,
      ...overrides?.authConfig,
    },
    executionConfig: {
      ...baseConfig.executionConfig,
      ...overrides?.executionConfig,
    },
    providerConfig: {
      ...baseConfig.providerConfig,
      ...overrides?.providerConfig,
    },
    deploymentPosture: {
      ...baseConfig.deploymentPosture,
      ...overrides?.deploymentPosture,
    },
  });
  createdServers.push(app);

  return app;
}

export async function closeTestServer(server: TestServer) {
  const index = createdServers.indexOf(server);
  if (index >= 0) {
    createdServers.splice(index, 1);
  }
  await server.close();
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
