import { describe, expect, it } from "vitest";
import { authHeader, createTestServer, waitFor } from "./test-helpers";

describe("Flaude API", () => {
  it("reports session posture and revokes it on logout", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_session_test",
        email: "session@example.com",
        name: "Session Tester",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      tokens: { accessToken: string };
    };

    const meResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: "/v1/me",
    });
    expect(meResponse.statusCode).toBe(200);
    expect(meResponse.json()).toMatchObject({
      currentWorkspaceId: expect.any(String),
      session: {
        deviceId: "device_session_test",
        expiresAt: expect.any(String),
        sessionId: expect.any(String),
        stepUpUntil: null,
      },
    });

    const logoutResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      url: "/v1/auth/logout",
    });
    expect(logoutResponse.statusCode).toBe(200);
    expect(logoutResponse.json()).toMatchObject({
      ok: true,
    });

    const meAfterLogoutResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: "/v1/me",
    });
    expect(meAfterLogoutResponse.statusCode).toBe(401);
    expect(meAfterLogoutResponse.json()).toMatchObject({
      error: {
        code: "auth_expired",
      },
    });
  });

  it("supports auth, chat, build, and usage flows end-to-end", async () => {
    const app = await createTestServer();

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

    const authHeaders = {
      authorization: `Bearer ${registerBody.tokens.accessToken}`,
    };

    const catalogResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: "/v1/catalog/providers",
    });
    expect(catalogResponse.statusCode).toBe(200);
    expect(catalogResponse.json()).toMatchObject({
      runtimeMode: "mock",
      providers: expect.arrayContaining([
        expect.objectContaining({
          providerId: "mock",
          readiness: expect.objectContaining({
            requestPath: "mock",
          }),
        }),
      ]),
    });

    const chatSessionResponse = await app.inject({
      headers: authHeaders,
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
        ...authHeaders,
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
        headers: authHeaders,
        method: "GET",
        url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}`,
      });
      const body = chat.json() as { messages: Array<{ role: string }> };
      return body.messages.some((message) => message.role === "assistant");
    });

    const buildResponse = await app.inject({
      headers: {
        ...authHeaders,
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
        headers: authHeaders,
        method: "GET",
        url: `/v1/projects/${registerBody.project.id}`,
      });
      const body = project.json() as {
        files: Array<{ content?: string; path: string }>;
        project: { previewUrl: string | null };
      };
      expect(body.files[0]).not.toHaveProperty("content");
      return Boolean(body.project.previewUrl);
    });

    const fileResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/projects/${registerBody.project.id}/files/content?path=${encodeURIComponent("index.html")}`,
    });
    expect(fileResponse.statusCode).toBe(200);
    const fileBody = fileResponse.json() as { file: { content: string; path: string } };
    expect(fileBody.file.path).toBe("index.html");
    expect(fileBody.file.content).toContain("Flaude preview artifact");
    expect(fileBody.file.content).toContain("Hello from your mobile workspace.");

    const usageResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/usage/live?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(usageResponse.statusCode).toBe(200);
    const usageBody = usageResponse.json() as {
      entries: Array<{ category: string; metadata: Record<string, unknown> }>;
      reconciliation: { pendingEntries: number; settledEntries: number };
      thresholds: { budgetRemainingCents: number; tokensRemaining: number };
    };
    expect(usageBody.entries.length).toBeGreaterThan(0);
    expect(usageBody.reconciliation.settledEntries).toBeGreaterThan(0);
    expect(usageBody.thresholds.budgetRemainingCents).toBeGreaterThanOrEqual(0);
    expect(
      usageBody.entries.some(
        (entry) => entry.category === "chat" && typeof entry.metadata.estimateConfidence === "string",
      ),
    ).toBe(true);

    const jobsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/jobs?workspaceId=${registerBody.currentWorkspaceId}&limit=10`,
    });
    expect(jobsResponse.statusCode).toBe(200);
    expect(jobsResponse.json()).toMatchObject({
      jobs: expect.any(Array),
    });
  }, 20_000);
});
