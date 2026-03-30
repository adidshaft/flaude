import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildServer } from "./server";

type TestServer = Awaited<ReturnType<typeof buildServer>>;

const createdServers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(createdServers.splice(0).map((server) => server.close()));
});

describe("Flaude API", () => {
  it("supports auth, chat, build, and usage flows end-to-end", async () => {
    const dbPath = await mkdtemp(join(tmpdir(), "flaude-db-"));
    const storageRoot = await mkdtemp(join(tmpdir(), "flaude-storage-"));
    const app = await buildServer({
      dbPath,
      enableEmbeddedWorker: true,
      host: "127.0.0.1",
      jwtSecret: "test-secret-123456789",
      nodeEnv: "test",
      port: 0,
      providerConfig: {
        forceMock: true,
      },
      storageRoot,
    });
    createdServers.push(app);

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_test",
        email: "builder@example.com",
        name: "Builder",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      project: { id: string };
      tokens: { accessToken: string };
    };

    const authHeader = {
      authorization: `Bearer ${registerBody.tokens.accessToken}`,
    };

    const catalogResponse = await app.inject({
      headers: authHeader,
      method: "GET",
      url: "/v1/catalog/providers",
    });
    expect(catalogResponse.statusCode).toBe(200);

    const chatSessionResponse = await app.inject({
      headers: authHeader,
      method: "POST",
      payload: {
        modelId: "mock/ship-fast",
        projectId: registerBody.project.id,
        providerId: "mock",
        title: "Test Chat",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(chatSessionResponse.statusCode).toBe(200);
    const chatSessionBody = chatSessionResponse.json() as { chatSession: { id: string } };

    const messageResponse = await app.inject({
      headers: {
        ...authHeader,
        "idempotency-key": "chat-test-1",
      },
      method: "POST",
      payload: {
        content: "Give me a short mobile-safe plan.",
      },
      url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
    });
    expect(messageResponse.statusCode).toBe(200);

    await waitFor(async () => {
      const chat = await app.inject({
        headers: authHeader,
        method: "GET",
        url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}`,
      });
      const body = chat.json() as { messages: Array<{ role: string }> };
      return body.messages.some((message) => message.role === "assistant");
    });

    const buildResponse = await app.inject({
      headers: {
        ...authHeader,
        "idempotency-key": "build-test-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/builds",
    });
    expect(buildResponse.statusCode).toBe(200);

    await waitFor(async () => {
      const project = await app.inject({
        headers: authHeader,
        method: "GET",
        url: `/v1/projects/${registerBody.project.id}`,
      });
      const body = project.json() as { project: { previewUrl: string | null } };
      return Boolean(body.project.previewUrl);
    });

    const usageResponse = await app.inject({
      headers: authHeader,
      method: "GET",
      url: `/v1/usage/live?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(usageResponse.statusCode).toBe(200);
    const usageBody = usageResponse.json() as { entries: unknown[] };
    expect(usageBody.entries.length).toBeGreaterThan(0);
  });
});

async function waitFor(check: () => Promise<boolean>, timeoutMs = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Condition was not met before timeout.");
}
