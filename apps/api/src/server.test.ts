import { describe, expect, it } from "vitest";
import { encryptSecret } from "@flaude/security";
import { authHeader, closeTestServer, createTestServer, waitFor } from "./test-helpers";

const TEST_JWT_SECRET = "test-secret-123456789";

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

  it("deletes the current account and allows the email to be reused", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_delete_test",
        email: "delete-me@example.com",
        name: "Delete Me",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      tokens: { accessToken: string };
    };

    const deleteResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "DELETE",
      url: "/v1/account",
    });
    expect(deleteResponse.statusCode).toBe(200);
    expect(deleteResponse.json()).toMatchObject({
      ok: true,
    });

    const meAfterDeleteResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: "/v1/me",
    });
    expect(meAfterDeleteResponse.statusCode).toBe(401);

    const reregisterResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_delete_test_reuse",
        email: "delete-me@example.com",
        name: "Delete Me Again",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(reregisterResponse.statusCode).toBe(200);
  });

  it("serves privacy, terms, and outside-the-app deletion pages from the API host", async () => {
    const app = await createTestServer();

    const privacyResponse = await app.inject({
      method: "GET",
      url: "/privacy",
    });
    expect(privacyResponse.statusCode).toBe(200);
    expect(privacyResponse.headers["content-type"]).toContain("text/html");
    expect(privacyResponse.body).toContain("Flaude Privacy Policy");
    expect(privacyResponse.body).toContain("Account Deletion page");

    const termsResponse = await app.inject({
      method: "GET",
      url: "/terms",
    });
    expect(termsResponse.statusCode).toBe(200);
    expect(termsResponse.body).toContain("Flaude Terms of Service");
    expect(termsResponse.body).toContain("outside-the-app route");

    const deletionResponse = await app.inject({
      method: "GET",
      url: "/account-deletion",
    });
    expect(deletionResponse.statusCode).toBe(200);
    expect(deletionResponse.body).toContain("You can delete your account in the app from More &gt; Delete account.");
    expect(deletionResponse.body).toContain("support@flaude.app");
  });

  it("stores AI disclosure acknowledgements server-side so they restore across devices", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_disclosure_primary",
        email: "disclosure@example.com",
        name: "Disclosure Tester",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const initialListResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/ai-disclosures`,
    });
    expect(initialListResponse.statusCode).toBe(200);
    expect(initialListResponse.json()).toMatchObject({
      acknowledgements: [],
    });

    const acknowledgeResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        credentialSource: "workspace_byok",
        modelId: "openai/gpt-5.4",
        modelLabel: "OpenAI GPT-5.4",
        providerId: "openai",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "Launch planning",
      },
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/ai-disclosures`,
    });
    expect(acknowledgeResponse.statusCode).toBe(200);
    expect(acknowledgeResponse.json()).toMatchObject({
      acknowledgement: {
        credentialSource: "workspace_byok",
        lastDeviceId: "device_disclosure_primary",
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        requestPath: "live",
        workspaceId: registerBody.currentWorkspaceId,
      },
    });

    const secondDeviceLoginResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_disclosure_secondary",
        email: "disclosure@example.com",
        password: "mobile-first",
      },
      url: "/v1/auth/login",
    });
    expect(secondDeviceLoginResponse.statusCode).toBe(200);
    const secondDeviceBody = secondDeviceLoginResponse.json() as {
      tokens: { accessToken: string };
    };

    const secondDeviceListResponse = await app.inject({
      headers: authHeader(secondDeviceBody.tokens.accessToken),
      method: "GET",
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/ai-disclosures`,
    });
    expect(secondDeviceListResponse.statusCode).toBe(200);
    expect(secondDeviceListResponse.json()).toMatchObject({
      acknowledgements: [
        {
          credentialSource: "workspace_byok",
          lastDeviceId: "device_disclosure_primary",
          modelLabel: "OpenAI GPT-5.4",
          providerId: "openai",
          providerLabel: "OpenAI",
          threadLabel: "Launch planning",
          workspaceId: registerBody.currentWorkspaceId,
        },
      ],
    });

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const auditEventsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url:
        `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events` +
        `?eventType=workspace.ai_disclosure_acknowledged&limit=5`,
    });
    expect(auditEventsResponse.statusCode).toBe(200);
    expect(auditEventsResponse.json()).toMatchObject({
      auditEvents: [
        expect.objectContaining({
          details: expect.objectContaining({
            credentialSource: "workspace_byok",
            modelId: "openai/gpt-5.4",
            providerId: "openai",
            requestPath: "live",
          }),
          entityId: registerBody.currentWorkspaceId,
          entityType: "workspace",
          eventType: "workspace.ai_disclosure_acknowledged",
        }),
      ],
    });
  });

  it("blocks live chat sends until the server-backed AI disclosure is acknowledged", async () => {
    const app = await createTestServer({
      providerConfig: {
        anthropicApiKey: undefined,
        forceMock: false,
        googleApiKey: undefined,
        liveProviderAllowlist: ["openai"],
        openaiApiKey: undefined,
      },
    });

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_live_disclosure_gate",
        email: "live-disclosure@example.com",
        name: "Live Disclosure Tester",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
      user: { id: string };
    };

    const store = (
      app as unknown as {
        store: {
          saveProviderKey: (input: {
            label: string;
            providerId: "openai";
            secretCiphertext: string;
            secretHint: string;
            userId: string;
            workspaceId: string;
          }) => Promise<void>;
        };
      }
    ).store;
    await store.saveProviderKey({
      label: "Workspace OpenAI",
      providerId: "openai",
      secretCiphertext: encryptSecret("workspace-openai-key", TEST_JWT_SECRET),
      secretHint: "***-key",
      userId: registerBody.user.id,
      workspaceId: registerBody.currentWorkspaceId,
    });

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createSessionResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        title: "Disclosure gate",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(createSessionResponse.statusCode).toBe(200);
    const chatSessionId = (createSessionResponse.json() as { chatSession: { id: string } }).chatSession.id;

    const blockedMessageResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-message-disclosure-gate-1",
      },
      method: "POST",
      payload: {
        content: "Review this launch plan.",
      },
      url: `/v1/chat/sessions/${chatSessionId}/messages`,
    });
    expect(blockedMessageResponse.statusCode).toBe(409);
    expect(blockedMessageResponse.json()).toMatchObject({
      error: {
        code: "ai_disclosure_required",
      },
    });

    const acknowledgeResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        credentialSource: "workspace_byok",
        modelId: "openai/gpt-5.4",
        modelLabel: "OpenAI GPT-5.4",
        providerId: "openai",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "Disclosure gate",
      },
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/ai-disclosures`,
    });
    expect(acknowledgeResponse.statusCode).toBe(200);

    const allowedMessageResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-message-disclosure-gate-2",
      },
      method: "POST",
      payload: {
        content: "Review this launch plan.",
      },
      url: `/v1/chat/sessions/${chatSessionId}/messages`,
    });
    expect(allowedMessageResponse.statusCode).toBe(200);
  });

  it("supports durable terminal session tabs with replayable command state", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_test",
        email: "terminal@example.com",
        name: "Terminal Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);

    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-session-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "CLI tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string; status: string };
    };
    expect(terminalSessionBody.terminalSession.status).toBe("idle");

    const [sendCommandResponse, duplicateSendCommandResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "terminal-command-1",
        },
        method: "POST",
        payload: {
          command: "pwd",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "terminal-command-1",
        },
        method: "POST",
        payload: {
          command: "pwd",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      }),
    ]);
    expect(sendCommandResponse.statusCode).toBe(200);
    const sendCommandBody = sendCommandResponse.json() as {
      job: { id: string; payload: Record<string, unknown>; terminalSessionId: string | null };
      terminalSession: { currentJobId: string | null; status: string };
    };
    expect(sendCommandBody.job.terminalSessionId).toBe(terminalSessionBody.terminalSession.id);
    expect(sendCommandBody.terminalSession.currentJobId).toBe(sendCommandBody.job.id);
    expect(sendCommandBody.terminalSession.status).toBe("running");
    expect(sendCommandBody.job.payload).toMatchObject({
      cancelRequestedAt: null,
      previewUrl: null,
      remoteExecution: null,
    });
    expect(sendCommandBody.job.payload).not.toHaveProperty("auditContext");
    expect(sendCommandBody.job.payload).not.toHaveProperty("executionPolicy");

    expect(duplicateSendCommandResponse.statusCode).toBe(200);
    const duplicateSendCommandBody = duplicateSendCommandResponse.json() as {
      job: { id: string };
      terminalSession: { currentJobId: string | null; status: string };
    };
    expect(duplicateSendCommandBody.job.id).toBe(sendCommandBody.job.id);
    expect(duplicateSendCommandBody.terminalSession.currentJobId).toBe(sendCommandBody.job.id);
    expect(duplicateSendCommandBody.terminalSession.status).toBe("running");

    const usageEntries = await (
      app as unknown as {
        store: {
          listUsageEntries: (workspaceId: string, limit?: number) => Promise<Array<{ category: string; jobId: string | null }>>;
        };
      }
    ).store.listUsageEntries(registerBody.currentWorkspaceId, 20);
    expect(usageEntries.filter((entry) => entry.category === "run")).toHaveLength(1);
    expect(usageEntries.find((entry) => entry.category === "run")?.jobId).toBe(sendCommandBody.job.id);

    await waitFor(async () => {
      const response = await app.inject({
        headers: authHeaders,
        method: "GET",
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}`,
      });
      const body = response.json() as {
        currentJob: { status: string } | null;
        jobs: Array<{ id: string; status: string }>;
        terminalSession: { currentJobId: string | null; status: string };
      };
      return (
        body.currentJob === null &&
        body.terminalSession.currentJobId === null &&
        body.terminalSession.status === "idle" &&
        body.jobs.some((job) => job.id === sendCommandBody.job.id && job.status === "succeeded")
      );
    }, 10_000);

    const terminalDetailResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}`,
    });
    expect(terminalDetailResponse.statusCode).toBe(200);
    const terminalDetailBody = terminalDetailResponse.json() as {
      jobs: Array<{ id: string; payload: Record<string, unknown> }>;
    };
    const completedJob = terminalDetailBody.jobs.find((job) => job.id === sendCommandBody.job.id);
    expect(completedJob?.payload).toMatchObject({
      cancelRequestedAt: null,
      previewUrl: null,
      remoteExecution: null,
    });
    expect(completedJob?.payload).not.toHaveProperty("auditContext");
    expect(completedJob?.payload).not.toHaveProperty("executionPolicy");

    const terminalEventsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/events`,
    });
    expect(terminalEventsResponse.statusCode).toBe(200);
    const terminalEventsBody = terminalEventsResponse.json() as {
      events: Array<{ auditContext: Record<string, unknown>; eventType: string; payload: Record<string, unknown> }>;
      jobs: Array<{ id: string }>;
      terminalSession: { id: string };
    };
    expect(terminalEventsBody.terminalSession.id).toBe(terminalSessionBody.terminalSession.id);
    expect(terminalEventsBody.jobs.some((job) => job.id === sendCommandBody.job.id)).toBe(true);
    expect(terminalEventsBody.events.some((event) => event.eventType === "terminal.command_accepted")).toBe(true);
    expect(terminalEventsBody.events.some((event) => event.eventType === "terminal.command_finished")).toBe(true);
    expect(
      terminalEventsBody.events.some(
        (event) =>
          "executionPolicy" in event.payload || "manifestPath" in event.payload || "workspaceDir" in event.payload,
      ),
    ).toBe(false);

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const workspaceAuditResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url:
        `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events` +
        `?terminalSessionId=${terminalSessionBody.terminalSession.id}&eventType=terminal.command_finished&limit=5`,
    });
    expect(workspaceAuditResponse.statusCode).toBe(200);
    expect(workspaceAuditResponse.json()).toMatchObject({
      auditEvents: [
        {
          auditContext: {
            jobId: sendCommandBody.job.id,
            terminalSessionId: terminalSessionBody.terminalSession.id,
          },
          details: {
            jobId: sendCommandBody.job.id,
            status: "succeeded",
          },
          entityId: terminalSessionBody.terminalSession.id,
          entityType: "terminal_session",
          eventType: "terminal.command_finished",
          kind: "stream_event",
          summary: "Finished terminal command as succeeded",
          workspaceId: registerBody.currentWorkspaceId,
        },
      ],
      nextCursor: null,
    });

    const archiveResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/archive`,
    });
    expect(archiveResponse.statusCode).toBe(200);
    expect(archiveResponse.json()).toMatchObject({
      terminalSession: {
        status: "archived",
      },
    });

    const sessionsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/terminal/sessions?workspaceId=${registerBody.currentWorkspaceId}&includeArchived=true`,
    });
    expect(sessionsResponse.statusCode).toBe(200);
    expect(sessionsResponse.json()).toMatchObject({
      terminalSessions: expect.arrayContaining([
        expect.objectContaining({
          id: terminalSessionBody.terminalSession.id,
          status: "archived",
        }),
      ]),
    });
  }, 20_000);

  it("enforces one active command per terminal tab across concurrent submits", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_concurrency_test",
        email: "terminal-concurrency@example.com",
        name: "Terminal Concurrency Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-concurrency-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Busy tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const [firstResponse, secondResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "terminal-concurrency-command-1",
        },
        method: "POST",
        payload: {
          command: "sleep 0.2",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "terminal-concurrency-command-2",
        },
        method: "POST",
        payload: {
          command: "sleep 0.2",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      }),
    ]);

    const statusCodes = [firstResponse.statusCode, secondResponse.statusCode].sort((left, right) => left - right);
    expect(statusCodes).toEqual([200, 409]);
    const rejectedResponse = firstResponse.statusCode === 409 ? firstResponse : secondResponse;
    expect(rejectedResponse.json()).toMatchObject({
      error: {
        code: "terminal_session_busy",
      },
    });
  });

  it("requires workspace BYOK on the beta BYOK plan before using a platform-managed live provider", async () => {
    const app = await createTestServer({
      providerConfig: {
        anthropicApiKey: undefined,
        forceMock: false,
        googleApiKey: undefined,
        liveProviderAllowlist: ["openai"],
        openaiApiKey: "env-openai-key",
      },
    });

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_beta_byok_gate",
        email: "beta-byok@example.com",
        name: "Beta BYOK",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const response = await app.inject({
      headers: {
        ...authHeader(registerBody.tokens.accessToken),
        "idempotency-key": "chat-session-byok-required",
      },
      method: "POST",
      payload: {
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        title: "Managed attempt",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: {
        code: "provider_unavailable",
        details: {
          readiness: {
            reasonCode: "plan_requires_byok",
          },
        },
      },
    });
  });

  it("allows BYOK live provider work on the beta BYOK plan without managed credits", async () => {
    const app = await createTestServer({
      providerConfig: {
        anthropicApiKey: undefined,
        forceMock: false,
        googleApiKey: undefined,
        liveProviderAllowlist: ["openai"],
        openaiApiKey: undefined,
      },
    });

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_beta_byok_live",
        email: "beta-byok-live@example.com",
        name: "Beta BYOK Live",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
      user: { id: string };
    };

    const store = (
      app as unknown as {
        store: {
          saveProviderKey: (input: {
            label: string;
            providerId: "openai";
            secretCiphertext: string;
            secretHint: string;
            userId: string;
            workspaceId: string;
          }) => Promise<void>;
        };
      }
    ).store;
    await store.saveProviderKey({
      label: "Workspace OpenAI",
      providerId: "openai",
      secretCiphertext: encryptSecret("workspace-openai-key", TEST_JWT_SECRET),
      secretHint: "***-key",
      userId: registerBody.user.id,
      workspaceId: registerBody.currentWorkspaceId,
    });

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-session-byok-ok",
      },
      method: "POST",
      payload: {
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        title: "BYOK thread",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(createSessionResponse.statusCode).toBe(200);
    const chatSessionId = (createSessionResponse.json() as { chatSession: { id: string } }).chatSession.id;

    const acknowledgeResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        credentialSource: "workspace_byok",
        modelId: "openai/gpt-5.4",
        modelLabel: "OpenAI GPT-5.4",
        providerId: "openai",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "BYOK thread",
      },
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/ai-disclosures`,
    });
    expect(acknowledgeResponse.statusCode).toBe(200);

    const messageResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-message-byok-ok",
      },
      method: "POST",
      payload: {
        content: "Review this architecture briefly.",
      },
      url: `/v1/chat/sessions/${chatSessionId}/messages`,
    });

    expect(messageResponse.statusCode).toBe(200);
  });

  it("blocks platform-managed chat when managed credits are exhausted", async () => {
    const app = await createTestServer({
      providerConfig: {
        anthropicApiKey: undefined,
        forceMock: false,
        googleApiKey: undefined,
        liveProviderAllowlist: ["openai"],
        openaiApiKey: "env-openai-key",
      },
    });

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_managed_credit_block",
        email: "managed-credit@example.com",
        name: "Managed Credit Block",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const store = (
      app as unknown as {
        store: {
          updateWorkspaceLimits: (
            workspaceId: string,
            input: {
              billingStatus?: "beta" | "active" | "past_due" | "restricted";
              managedCreditBalanceCents?: number;
              planId?: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
            },
          ) => Promise<unknown>;
        };
      }
    ).store;
    await store.updateWorkspaceLimits(registerBody.currentWorkspaceId, {
      billingStatus: "active",
      managedCreditBalanceCents: 1,
      planId: "pilot_managed",
    });

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-session-managed-credit",
      },
      method: "POST",
      payload: {
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        title: "Managed thread",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(createSessionResponse.statusCode).toBe(200);
    const chatSessionId = (createSessionResponse.json() as { chatSession: { id: string } }).chatSession.id;

    const acknowledgeResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        credentialSource: "environment_managed",
        modelId: "openai/gpt-5.4",
        modelLabel: "OpenAI GPT-5.4",
        providerId: "openai",
        providerLabel: "OpenAI",
        requestPath: "live",
        threadLabel: "Managed thread",
      },
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/ai-disclosures`,
    });
    expect(acknowledgeResponse.statusCode).toBe(200);

    const messageResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-message-managed-credit",
      },
      method: "POST",
      payload: {
        content: "Give me a detailed plan for the rollout.",
      },
      url: `/v1/chat/sessions/${chatSessionId}/messages`,
    });

    expect(messageResponse.statusCode).toBe(402);
    expect(messageResponse.json()).toMatchObject({
      error: {
        code: "managed_credits_exhausted",
      },
    });
  });

  it("persists admin billing changes and returns recent billing events", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_admin_billing",
        email: "admin-billing@example.com",
        name: "Admin Billing",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const updateResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "workspace-billing-update-1",
      },
      method: "PATCH",
      payload: {
        billingStatus: "active",
        managedCreditBalanceCents: 4200,
        planId: "pilot_managed",
      },
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}`,
    });

    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.json()).toMatchObject({
      billing: {
        billingStatus: "active",
        entitlements: {
          planId: "pilot_managed",
        },
        managedCreditBalanceCents: 4200,
      },
      workspace: {
        billingStatus: "active",
        managedCreditBalanceCents: 4200,
        planId: "pilot_managed",
      },
    });

    const adminWorkspaceResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}`,
    });

    expect(adminWorkspaceResponse.statusCode).toBe(200);
    expect(adminWorkspaceResponse.json()).toMatchObject({
      billing: {
        billingStatus: "active",
        entitlements: {
          planId: "pilot_managed",
        },
      },
      recentBillingEvents: expect.arrayContaining([
        expect.objectContaining({
          eventType: "plan_changed",
        }),
        expect.objectContaining({
          eventType: "status_changed",
        }),
        expect.objectContaining({
          eventType: "credit_adjusted",
        }),
      ]),
    });

    const auditEventsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events?eventType=workspace.billing_updated&limit=5`,
    });

    expect(auditEventsResponse.statusCode).toBe(200);
    expect(auditEventsResponse.json()).toMatchObject({
      auditEvents: [
        expect.objectContaining({
          auditContext: expect.objectContaining({
            requestId: expect.any(String),
            userId: expect.any(String),
          }),
          details: expect.objectContaining({
            billingStatus: "active",
            changedFields: expect.arrayContaining(["billingStatus", "managedCreditBalanceCents", "planId"]),
            managedCreditBalanceCents: 4200,
            planId: "pilot_managed",
          }),
          entityId: registerBody.currentWorkspaceId,
          entityType: "workspace",
          eventType: "workspace.billing_updated",
          kind: "stream_event",
          summary: expect.stringContaining("Updated workspace billing controls"),
        }),
      ],
    });
  });

  it("rejects low-credit warnings above the managed-credit balance on managed plans", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_admin_warning_validation",
        email: "admin-warning@example.com",
        name: "Admin Warning",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const updateResponse = await app.inject({
      headers: authHeaders,
      method: "PATCH",
      payload: {
        lowCreditWarningCents: 5001,
        managedCreditBalanceCents: 5000,
        planId: "pilot_managed",
      },
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}`,
    });

    expect(updateResponse.statusCode).toBe(400);
    expect(updateResponse.json()).toMatchObject({
      error: {
        code: "workspace_low_credit_warning_invalid",
      },
    });
  });

  it("records workspace activation checkpoints in the admin audit timeline", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_activation_events",
        email: "activation@example.com",
        name: "Activation Owner",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };
    const authHeaders = authHeader(registerBody.tokens.accessToken);

    const activationResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        checkpoint: "workspace.activation_viewed",
        detail: "Viewed Home activation context.",
        surface: "Home",
      },
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/activation-events`,
    });

    expect(activationResponse.statusCode).toBe(200);
    expect(activationResponse.json()).toEqual({ ok: true });

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const auditEventsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url:
        `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events` +
        `?eventType=workspace.activation_checkpoint&limit=5`,
    });

    expect(auditEventsResponse.statusCode).toBe(200);
    expect(auditEventsResponse.json()).toMatchObject({
      auditEvents: [
        expect.objectContaining({
          details: expect.objectContaining({
            checkpoint: "workspace.activation_viewed",
            detail: "Viewed Home activation context.",
            surface: "Home",
          }),
          entityId: registerBody.currentWorkspaceId,
          entityType: "workspace",
          eventType: "workspace.activation_checkpoint",
          summary: "Recorded activation checkpoint: workspace.activation_viewed",
        }),
      ],
    });
  });

  it("reuses the original terminal job and usage reservation for concurrent same-key submits", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_idempotency_test",
        email: "terminal-idempotency@example.com",
        name: "Terminal Idempotency Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-idempotency-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Duplicate terminal submit guard",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const [firstResponse, secondResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "terminal-idempotency-command-1",
        },
        method: "POST",
        payload: {
          command: "sleep 0.2",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "terminal-idempotency-command-1",
        },
        method: "POST",
        payload: {
          command: "sleep 0.2",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      }),
    ]);

    expect(firstResponse.statusCode).toBe(200);
    expect(secondResponse.statusCode).toBe(200);
    const firstBody = firstResponse.json() as {
      job: { id: string };
      terminalSession: { currentJobId: string | null };
    };
    const secondBody = secondResponse.json() as {
      job: { id: string };
      terminalSession: { currentJobId: string | null };
    };
    expect(firstBody.job.id).toBe(secondBody.job.id);
    expect(firstBody.terminalSession.currentJobId).toBe(firstBody.job.id);
    expect(secondBody.terminalSession.currentJobId).toBe(firstBody.job.id);

    const usageEntries = await (
      app as unknown as {
        store: {
          listUsageEntries: (workspaceId: string, limit?: number) => Promise<Array<{ category: string; jobId: string | null }>>;
        };
      }
    ).store.listUsageEntries(registerBody.currentWorkspaceId, 20);

    expect(usageEntries.filter((entry) => entry.category === "run")).toHaveLength(1);
    expect(usageEntries.find((entry) => entry.category === "run")?.jobId).toBe(firstBody.job.id);
  });

  it("drains embedded worker shutdown while a terminal command is still running", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_shutdown_test",
        email: "terminal-shutdown@example.com",
        name: "Terminal Shutdown Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-shutdown-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Shutdown tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const commandResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-shutdown-command-1",
      },
      method: "POST",
      payload: {
        command: "sleep 0.5",
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(commandResponse.statusCode).toBe(200);
    const commandBody = commandResponse.json() as {
      job: { id: string };
    };

    await waitFor(async () => {
      const response = await app.inject({
        headers: authHeaders,
        method: "GET",
        url: `/v1/jobs/${commandBody.job.id}`,
      });
      const body = response.json() as {
        job: { status: string };
      };
      return body.job.status === "running";
    }, 10_000);

    await expect(closeTestServer(app)).resolves.toBeUndefined();
  }, 20_000);

  it("uses settled actuals plus pending estimates when enforcing workspace command budgets", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_budget_truth_test",
        email: "budget@example.com",
        name: "Budget Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const meResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: "/v1/me",
    });
    expect(meResponse.statusCode).toBe(200);
    const meBody = meResponse.json() as { user: { id: string } };
    const store = (
      app as unknown as {
        store: {
          createUsageEntry: (input: {
            category: "run";
            estimateCostCents: number;
            estimateTokens: number;
            userId: string;
            workspaceId: string;
          }) => Promise<{ id: string }>;
          getUsageSummary: (workspaceId: string) => Promise<Record<string, unknown> | null>;
          listUsageEntries: (workspaceId: string, limit?: number) => Promise<Array<{ id: string }>>;
          settleUsageEntry: (
            usageId: string,
            actualTokens: number,
            actualCostCents: number,
            status?: "estimated" | "settled" | "reversed",
            metadata?: Record<string, unknown>,
          ) => Promise<void>;
          updateWorkspaceLimits: (
            workspaceId: string,
            input: { dailyBudgetCents?: number; dailyTokenLimit?: number },
          ) => Promise<unknown>;
        };
      }
    ).store;

    await store.updateWorkspaceLimits(registerBody.currentWorkspaceId, {
      dailyBudgetCents: 50,
      dailyTokenLimit: 100_000,
    });
    const settledEntry = await store.createUsageEntry({
      category: "run",
      estimateCostCents: 10,
      estimateTokens: 100,
      userId: meBody.user.id,
      workspaceId: registerBody.currentWorkspaceId,
    });
    await store.settleUsageEntry(settledEntry.id, 100, 45, "settled", {
      settlementSource: "execution_measured",
    });
    await store.createUsageEntry({
      category: "run",
      estimateCostCents: 5,
      estimateTokens: 50,
      userId: meBody.user.id,
      workspaceId: registerBody.currentWorkspaceId,
    });

    const summaryBefore = await store.getUsageSummary(registerBody.currentWorkspaceId);
    expect(summaryBefore).toMatchObject({
      pendingEstimatedCostCents: 5,
      settledCostCents: 45,
    });

    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "budget-terminal-session-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Budget tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const blockedCommandResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "budget-terminal-command-1",
      },
      method: "POST",
      payload: {
        command: "pwd",
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(blockedCommandResponse.statusCode).toBe(402);
    expect(blockedCommandResponse.json()).toMatchObject({
      error: {
        code: "quota_exceeded",
        details: expect.objectContaining({
          nextCost: 52,
        }),
      },
    });

    const usageEntries = await store.listUsageEntries(registerBody.currentWorkspaceId, 20);
    expect(usageEntries).toHaveLength(2);
  });

  it("links usage entries back to queued jobs for audit trails", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_usage_link_test",
        email: "usage-link@example.com",
        name: "Usage Link Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "usage-link-terminal-session-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Linked audit tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const sendCommandResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "usage-link-terminal-command-1",
      },
      method: "POST",
      payload: {
        command: "pwd",
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(sendCommandResponse.statusCode).toBe(200);
    const sendCommandBody = sendCommandResponse.json() as {
      job: { id: string };
    };

    const usageResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/usage/live?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(usageResponse.statusCode).toBe(200);
    const usageBody = usageResponse.json() as {
      entries: Array<{ category: string; jobId: string | null }>;
    };
    expect(
      usageBody.entries.some(
        (entry) => entry.category === "run" && entry.jobId === sendCommandBody.job.id,
      ),
    ).toBe(true);
  });

  it("reuses the original chat job and usage reservation for concurrent duplicate message submits", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_chat_idempotency_test",
        email: "chat-idempotency@example.com",
        name: "Chat Idempotency Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createChatSessionResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        modelId: "mock/ship-fast",
        projectId: registerBody.project.id,
        providerId: "mock",
        title: "Duplicate submit guard",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(createChatSessionResponse.statusCode).toBe(200);
    const chatSessionBody = createChatSessionResponse.json() as {
      chatSession: { id: string };
    };

    const [firstResponse, secondResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "chat-idempotency-message-1",
        },
        method: "POST",
        payload: {
          content: "Plan the next backend hardening slice.",
        },
        url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "chat-idempotency-message-1",
        },
        method: "POST",
        payload: {
          content: "Plan the next backend hardening slice.",
        },
        url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
      }),
    ]);
    expect(firstResponse.statusCode).toBe(200);
    expect(secondResponse.statusCode).toBe(200);
    const firstBody = firstResponse.json() as {
      job: { id: string };
      message: { id: string };
    };
    const secondBody = secondResponse.json() as {
      job: { id: string };
      message: { id: string };
    };

    expect(secondBody.job.id).toBe(firstBody.job.id);
    expect(secondBody.message.id).toBe(firstBody.message.id);

    const usageEntries = await (
      app as unknown as {
        store: {
          listUsageEntries: (workspaceId: string, limit?: number) => Promise<Array<{ category: string; jobId: string | null }>>;
        };
      }
    ).store.listUsageEntries(registerBody.currentWorkspaceId, 20);

    expect(usageEntries.filter((entry) => entry.category === "chat")).toHaveLength(1);
    expect(usageEntries.find((entry) => entry.category === "chat")?.jobId).toBe(firstBody.job.id);
  });

  it("replays a completed chat job response when audit logging fails after the durable commit", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_chat_replay_test",
        email: "chat-replay@example.com",
        name: "Chat Replay Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createChatSessionResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        modelId: "mock/ship-fast",
        projectId: registerBody.project.id,
        providerId: "mock",
        title: "Replay-safe commit",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(createChatSessionResponse.statusCode).toBe(200);
    const chatSessionBody = createChatSessionResponse.json() as {
      chatSession: { id: string };
    };

    const apiStore = (app as unknown as {
      store: {
        appendEvent: (event: { entityId: string; eventType: string; payload: Record<string, unknown> }) => Promise<unknown>;
        listJobs: (workspaceId: string) => Promise<Array<{ id: string; type: string }>>;
      };
    }).store;
    const originalAppendEvent = apiStore.appendEvent.bind(apiStore);
    let failOnce = true;
    apiStore.appendEvent = async (event) => {
      if (failOnce && event.eventType === "job.queued") {
        failOnce = false;
        throw new Error("simulated audit failure");
      }

      return originalAppendEvent(event);
    };

    const payload = {
      content: "Recover this replay safely.",
    };

    const firstResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-replay-safe-1",
      },
      method: "POST",
      payload,
      url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
    });
    expect(firstResponse.statusCode).toBe(500);

    const secondResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-replay-safe-1",
      },
      method: "POST",
      payload,
      url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
    });
    expect(secondResponse.statusCode).toBe(200);
    const secondBody = secondResponse.json() as {
      job: { id: string };
      message: { id: string };
    };

    const jobs = await apiStore.listJobs(registerBody.currentWorkspaceId);
    expect(jobs.filter((job) => job.type === "chat_turn")).toHaveLength(1);
    expect(jobs[0]?.id).toBe(secondBody.job.id);
    expect(secondBody.message.id).toBeTruthy();
  });

  it("replays a completed terminal command response when audit logging fails after the durable commit", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_replay_safe_test",
        email: "terminal-replay-safe@example.com",
        name: "Terminal Replay Safe Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-replay-safe-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Replay-safe terminal",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const apiStore = (app as unknown as {
      store: {
        appendEvent: (event: {
          entityId: string;
          eventType: string;
          payload: Record<string, unknown>;
        }) => Promise<unknown>;
        listJobsByTerminalSession: (
          terminalSessionId: string,
          limit?: number,
        ) => Promise<Array<{ id: string; type: string }>>;
      };
    }).store;
    const originalAppendEvent = apiStore.appendEvent.bind(apiStore);
    let failOnce = true;
    apiStore.appendEvent = async (event) => {
      if (failOnce && event.eventType === "terminal.command_accepted") {
        failOnce = false;
        throw new Error("simulated terminal audit failure");
      }

      return originalAppendEvent(event);
    };

    const payload = {
      command: "echo terminal-replay-safe",
    };

    const firstResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-replay-safe-command-1",
      },
      method: "POST",
      payload,
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(firstResponse.statusCode).toBe(500);

    const secondResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-replay-safe-command-1",
      },
      method: "POST",
      payload,
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(secondResponse.statusCode).toBe(200);
    const secondBody = secondResponse.json() as {
      job: { id: string };
      terminalSession: { id: string };
    };

    const jobs = await apiStore.listJobsByTerminalSession(terminalSessionBody.terminalSession.id);
    expect(jobs.filter((job) => job.type === "sandbox_command")).toHaveLength(1);
    expect(jobs[0]?.id).toBe(secondBody.job.id);
    expect(secondBody.terminalSession.id).toBe(terminalSessionBody.terminalSession.id);
  });

  it("replays completed build and deploy responses when audit logging fails after the durable commit", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_build_deploy_replay_safe_test",
        email: "build-deploy-replay-safe@example.com",
        name: "Build Deploy Replay Safe Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const apiStore = (app as unknown as {
      store: {
        appendEvent: (event: {
          entityId: string;
          eventType: string;
          payload: Record<string, unknown>;
        }) => Promise<unknown>;
        listJobs: (workspaceId: string) => Promise<Array<{ id: string; type: string }>>;
      };
    }).store;
    const originalAppendEvent = apiStore.appendEvent.bind(apiStore);
    const failedTypes = new Set<string>();
    apiStore.appendEvent = async (event) => {
      const jobType = typeof event.payload.type === "string" ? event.payload.type : null;
      if (event.eventType === "job.queued" && (jobType === "build" || jobType === "deploy") && !failedTypes.has(jobType)) {
        failedTypes.add(jobType);
        throw new Error(`simulated ${jobType} audit failure`);
      }

      return originalAppendEvent(event);
    };

    const buildPayload = {
      projectId: registerBody.project.id,
      workspaceId: registerBody.currentWorkspaceId,
    };

    const firstBuildResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "build-replay-safe-1",
      },
      method: "POST",
      payload: buildPayload,
      url: "/v1/builds",
    });
    expect(firstBuildResponse.statusCode).toBe(500);

    const secondBuildResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "build-replay-safe-1",
      },
      method: "POST",
      payload: buildPayload,
      url: "/v1/builds",
    });
    expect(secondBuildResponse.statusCode).toBe(200);
    const buildBody = secondBuildResponse.json() as { job: { id: string } };

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const deployPayload = {
      projectId: registerBody.project.id,
      workspaceId: registerBody.currentWorkspaceId,
    };

    const firstDeployResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "deploy-replay-safe-1",
      },
      method: "POST",
      payload: deployPayload,
      url: "/v1/deploys",
    });
    expect(firstDeployResponse.statusCode).toBe(500);

    const secondDeployResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "deploy-replay-safe-1",
      },
      method: "POST",
      payload: deployPayload,
      url: "/v1/deploys",
    });
    expect(secondDeployResponse.statusCode).toBe(200);
    const deployBody = secondDeployResponse.json() as { job: { id: string } };

    const jobs = await apiStore.listJobs(registerBody.currentWorkspaceId);
    expect(jobs.filter((job) => job.type === "build")).toHaveLength(1);
    expect(jobs.filter((job) => job.type === "deploy")).toHaveLength(1);
    expect(jobs.find((job) => job.type === "build")?.id).toBe(buildBody.job.id);
    expect(jobs.find((job) => job.type === "deploy")?.id).toBe(deployBody.job.id);
  });

  it("reuses the original chat session for concurrent duplicate session creation", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_chat_session_idempotency_test",
        email: "chat-session-idempotency@example.com",
        name: "Chat Session Idempotency Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const payload = {
      conversationMode: "planning",
      modelId: "mock/ship-fast",
      projectId: registerBody.project.id,
      providerId: "mock",
      title: "Retry-safe first chat turn",
      workspaceId: registerBody.currentWorkspaceId,
    };

    const [firstResponse, secondResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "chat-session-idempotency-1",
        },
        method: "POST",
        payload,
        url: "/v1/chat/sessions",
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "chat-session-idempotency-1",
        },
        method: "POST",
        payload,
        url: "/v1/chat/sessions",
      }),
    ]);

    expect(firstResponse.statusCode).toBe(200);
    expect(secondResponse.statusCode).toBe(200);

    const firstBody = firstResponse.json() as { chatSession: { id: string } };
    const secondBody = secondResponse.json() as { chatSession: { id: string } };
    expect(secondBody.chatSession.id).toBe(firstBody.chatSession.id);

    const chatSessions = await (
      app as unknown as {
        store: {
          listChatSessions: (workspaceId: string) => Promise<Array<{ id: string }>>;
        };
      }
    ).store.listChatSessions(registerBody.currentWorkspaceId);
    expect(chatSessions).toHaveLength(1);
  });

  it("rejects idempotency-key reuse when the request body changes", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_chat_idempotency_mismatch_test",
        email: "chat-idempotency-mismatch@example.com",
        name: "Chat Idempotency Mismatch Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createChatSessionResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        modelId: "mock/ship-fast",
        projectId: registerBody.project.id,
        providerId: "mock",
        title: "Duplicate mismatch guard",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(createChatSessionResponse.statusCode).toBe(200);
    const chatSessionBody = createChatSessionResponse.json() as {
      chatSession: { id: string };
    };

    const firstResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-idempotency-mismatch-1",
      },
      method: "POST",
      payload: {
        content: "Plan the next backend hardening slice.",
      },
      url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
    });
    expect(firstResponse.statusCode).toBe(200);

    const mismatchedResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "chat-idempotency-mismatch-1",
      },
      method: "POST",
      payload: {
        content: "Plan a different backend hardening slice.",
      },
      url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}/messages`,
    });
    expect(mismatchedResponse.statusCode).toBe(409);
    expect(mismatchedResponse.json()).toMatchObject({
      error: {
        code: "idempotency_key_reused_with_different_request",
      },
    });

    const usageEntries = await (
      app as unknown as {
        store: {
          listUsageEntries: (workspaceId: string, limit?: number) => Promise<Array<{ category: string }>>;
        };
      }
    ).store.listUsageEntries(registerBody.currentWorkspaceId, 20);
    expect(usageEntries.filter((entry) => entry.category === "chat")).toHaveLength(1);
  });

  it("blocks interpreter commands on the local terminal executor", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_policy_test",
        email: "terminal-policy@example.com",
        name: "Terminal Policy Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-policy-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Guarded tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const blockedResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-policy-command-1",
      },
      method: "POST",
      payload: {
        command: 'node -e "console.log(1)"',
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(blockedResponse.statusCode).toBe(403);
    expect(blockedResponse.json()).toMatchObject({
      error: {
        code: "policy_blocked",
        requestId: expect.any(String),
      },
    });
  });

  it("aggregates repeated blocked terminal commands into one active risk signal", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_policy_aggregate_test",
        email: "terminal-policy-aggregate@example.com",
        name: "Terminal Policy Aggregate Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-policy-aggregate-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Guarded tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    for (const idempotencyKey of [
      "terminal-policy-aggregate-command-1",
      "terminal-policy-aggregate-command-2",
      "terminal-policy-aggregate-command-3",
      "terminal-policy-aggregate-command-4",
      "terminal-policy-aggregate-command-5",
      "terminal-policy-aggregate-command-6",
    ]) {
      const blockedResponse = await app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": idempotencyKey,
        },
        method: "POST",
        payload: {
          command: 'node -e "console.log(1)"',
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      });
      expect(blockedResponse.statusCode).toBe(403);
    }

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const riskResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&status=active&limit=10`,
    });
    expect(riskResponse.statusCode).toBe(200);
    const riskBody = riskResponse.json() as {
      riskEvents: Array<{
        action: string;
        payload: Record<string, unknown>;
        reason: string;
        status: string;
      }>;
    };
    expect(riskBody.riskEvents).toHaveLength(1);
    expect(riskBody.riskEvents[0]).toMatchObject({
      action: "block",
      reason:
        "Executable 'node' is disabled on the current executor. Use a managed isolated sandbox before running interpreters or shell scripts.",
      status: "open",
    });
    expect(riskBody.riskEvents[0]?.payload).toMatchObject({
      aggregationKey: expect.any(String),
      kind: "policy_blocked",
      occurrenceCount: 6,
      recentJobIds: [],
    });
  });

  it("keeps post-spawn input unavailable on direct local terminal jobs", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_terminal_input_gate_test",
        email: "terminal-input-gate@example.com",
        name: "Terminal Input Gate Tester",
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

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createTerminalSessionResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-input-gate-create-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        title: "Input gate tab",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/terminal/sessions",
    });
    expect(createTerminalSessionResponse.statusCode).toBe(200);
    const terminalSessionBody = createTerminalSessionResponse.json() as {
      terminalSession: { id: string };
    };

    const sendCommandResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-input-gate-command-1",
      },
      method: "POST",
      payload: {
        command: "sleep 1",
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(sendCommandResponse.statusCode).toBe(200);
    const sendCommandBody = sendCommandResponse.json() as { job: { id: string } };

    await waitFor(async () => {
      const jobResponse = await app.inject({
        headers: authHeaders,
        method: "GET",
        url: `/v1/jobs/${sendCommandBody.job.id}`,
      });
      const jobBody = jobResponse.json() as { job: { status: string } };
      return jobBody.job.status === "running";
    }, 10_000);

    const inputResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-input-gate-send-1",
      },
      method: "POST",
      payload: {
        appendNewline: true,
        input: "hello",
      },
      url: `/v1/jobs/${sendCommandBody.job.id}/input`,
    });
    expect(inputResponse.statusCode).toBe(409);
    expect(inputResponse.json()).toMatchObject({
      error: {
        code: "input_unsupported",
      },
    });
  }, 20_000);

  it("supports cloud-service packaging while still failing closed for unsupported project types", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_project_gate_test",
        email: "project-gate@example.com",
        name: "Project Gate Tester",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const authHeaders = authHeader(registerBody.tokens.accessToken);

    const missingProjectBuildResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "missing-project-build-1",
      },
      method: "POST",
      payload: {
        projectId: "project_missing",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/builds",
    });
    expect(missingProjectBuildResponse.statusCode).toBe(404);
    expect(missingProjectBuildResponse.json()).toMatchObject({
      error: {
        code: "project_not_found",
      },
    });

    const createProjectResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        name: "Worker runtime",
        type: "cloud-service",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/projects",
    });
    expect(createProjectResponse.statusCode).toBe(200);
    const createProjectBody = createProjectResponse.json() as { project: { id: string } };

    const cloudServiceBuildResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "cloud-service-build-1",
      },
      method: "POST",
      payload: {
        projectId: createProjectBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/builds",
    });
    expect(cloudServiceBuildResponse.statusCode).toBe(200);
    const cloudServiceBuildBody = cloudServiceBuildResponse.json() as { job: { id: string } };

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const cloudServiceDeployResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "cloud-service-deploy-1",
      },
      method: "POST",
      payload: {
        projectId: createProjectBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(cloudServiceDeployResponse.statusCode).toBe(200);
    const cloudServiceDeployBody = cloudServiceDeployResponse.json() as { job: { id: string } };

    await waitFor(async () => {
      const projectResponse = await app.inject({
        headers: authHeaders,
        method: "GET",
        url: `/v1/projects/${createProjectBody.project.id}`,
      });
      const projectBody = projectResponse.json() as {
        artifacts: Array<{ contentType: string; kind: string }>;
        project: { previewUrl: string | null };
      };
      return (
        projectBody.project.previewUrl === null &&
        projectBody.artifacts.some((artifact) => artifact.kind === "build" && artifact.contentType === "application/gzip") &&
        projectBody.artifacts.some((artifact) => artifact.kind === "deploy" && artifact.contentType === "application/gzip")
      );
    }, 20_000);

    const createMobileProjectResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        name: "Pocket app",
        type: "mobile-app",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/projects",
    });
    expect(createMobileProjectResponse.statusCode).toBe(200);
    const mobileProjectBody = createMobileProjectResponse.json() as { project: { id: string } };

    const unsupportedBuildResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "unsupported-mobile-build-1",
      },
      method: "POST",
      payload: {
        projectId: mobileProjectBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/builds",
    });
    expect(unsupportedBuildResponse.statusCode).toBe(409);
    expect(unsupportedBuildResponse.json()).toMatchObject({
      error: {
        code: "project_type_unsupported",
        details: {
          action: "build",
          projectType: "mobile-app",
          supportedProjectTypes: ["website", "cloud-service"],
        },
      },
    });

    const unsupportedDeployResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "unsupported-mobile-deploy-1",
      },
      method: "POST",
      payload: {
        projectId: mobileProjectBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(unsupportedDeployResponse.statusCode).toBe(409);
    expect(unsupportedDeployResponse.json()).toMatchObject({
      error: {
        code: "project_type_unsupported",
        details: {
          action: "deploy",
          projectType: "mobile-app",
          supportedProjectTypes: ["website", "cloud-service"],
        },
      },
    });

    expect(cloudServiceBuildBody.job.id).toBeTruthy();
    expect(cloudServiceDeployBody.job.id).toBeTruthy();
  });

  it("reuses the original build and deploy jobs and usage reservations for concurrent same-key submits", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_build_deploy_idempotency_test",
        email: "build-deploy-idempotency@example.com",
        name: "Build Deploy Idempotency Tester",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const authHeaders = authHeader(registerBody.tokens.accessToken);
    const createProjectResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        name: "Idempotent package target",
        type: "cloud-service",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/projects",
    });
    expect(createProjectResponse.statusCode).toBe(200);
    const createProjectBody = createProjectResponse.json() as { project: { id: string } };

    const [firstBuildResponse, secondBuildResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "build-idempotency-1",
        },
        method: "POST",
        payload: {
          projectId: createProjectBody.project.id,
          workspaceId: registerBody.currentWorkspaceId,
        },
        url: "/v1/builds",
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "build-idempotency-1",
        },
        method: "POST",
        payload: {
          projectId: createProjectBody.project.id,
          workspaceId: registerBody.currentWorkspaceId,
        },
        url: "/v1/builds",
      }),
    ]);
    expect(firstBuildResponse.statusCode).toBe(200);
    expect(secondBuildResponse.statusCode).toBe(200);
    const firstBuildBody = firstBuildResponse.json() as { job: { id: string } };
    const secondBuildBody = secondBuildResponse.json() as { job: { id: string } };
    expect(secondBuildBody.job.id).toBe(firstBuildBody.job.id);

    const stepUpResponse = await app.inject({
      headers: authHeaders,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const [firstDeployResponse, secondDeployResponse] = await Promise.all([
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "deploy-idempotency-1",
        },
        method: "POST",
        payload: {
          projectId: createProjectBody.project.id,
          workspaceId: registerBody.currentWorkspaceId,
        },
        url: "/v1/deploys",
      }),
      app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "deploy-idempotency-1",
        },
        method: "POST",
        payload: {
          projectId: createProjectBody.project.id,
          workspaceId: registerBody.currentWorkspaceId,
        },
        url: "/v1/deploys",
      }),
    ]);
    expect(firstDeployResponse.statusCode).toBe(200);
    expect(secondDeployResponse.statusCode).toBe(200);
    const firstDeployBody = firstDeployResponse.json() as { job: { id: string } };
    const secondDeployBody = secondDeployResponse.json() as { job: { id: string } };
    expect(secondDeployBody.job.id).toBe(firstDeployBody.job.id);

    const usageEntries = await (
      app as unknown as {
        store: {
          listUsageEntries: (
            workspaceId: string,
            limit?: number,
          ) => Promise<Array<{ category: string; jobId: string | null }>>;
        };
      }
    ).store.listUsageEntries(registerBody.currentWorkspaceId, 20);

    expect(usageEntries.filter((entry) => entry.category === "build")).toHaveLength(1);
    expect(usageEntries.find((entry) => entry.category === "build")?.jobId).toBe(firstBuildBody.job.id);
    expect(usageEntries.filter((entry) => entry.category === "deploy")).toHaveLength(1);
    expect(usageEntries.find((entry) => entry.category === "deploy")?.jobId).toBe(firstDeployBody.job.id);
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
        conversationMode: "planning",
        modelId: "mock/ship-fast",
        projectId: registerBody.project.id,
        providerId: "mock",
        title: "Test Chat",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(chatSessionResponse.statusCode).toBe(200);
    const chatSessionBody = chatSessionResponse.json() as {
      chatSession: { conversationMode: "planning" | "fast"; id: string };
    };
    expect(chatSessionBody.chatSession.conversationMode).toBe("planning");

    const updateChatSessionResponse = await app.inject({
      headers: authHeaders,
      method: "PATCH",
      payload: {
        conversationMode: "fast",
      },
      url: `/v1/chat/sessions/${chatSessionBody.chatSession.id}`,
    });
    expect(updateChatSessionResponse.statusCode).toBe(200);
    expect(updateChatSessionResponse.json()).toMatchObject({
      chatSession: {
        conversationMode: "fast",
      },
    });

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
    expect(messageResponse.json()).toMatchObject({
      job: {
        payload: {
          cancelRequestedAt: null,
          previewUrl: null,
          remoteExecution: null,
        },
      },
    });
    expect((messageResponse.json() as { job: { payload: Record<string, unknown> } }).job.payload).not.toHaveProperty("auditContext");
    expect((messageResponse.json() as { job: { payload: Record<string, unknown> } }).job.payload).not.toHaveProperty("prompt");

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
    expect((buildResponse.json() as { job: { payload: Record<string, unknown> } }).job.payload).toMatchObject({
      cancelRequestedAt: null,
      previewUrl: null,
      remoteExecution: null,
    });
    expect((buildResponse.json() as { job: { payload: Record<string, unknown> } }).job.payload).not.toHaveProperty("auditContext");
    expect((buildResponse.json() as { job: { payload: Record<string, unknown> } }).job.payload).not.toHaveProperty("usageEntryId");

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
    expect(
      usageBody.entries.some(
        (entry) =>
          typeof entry.metadata.pricingVersion === "string" &&
          typeof entry.metadata.meterKind === "string" &&
          typeof entry.metadata.billingBasis === "string",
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
