import { describe, expect, it } from "vitest";
import { authHeader, closeTestServer, createTestServer, waitFor } from "./test-helpers";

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

    const sendCommandResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-command-1",
      },
      method: "POST",
      payload: {
        command: "pwd",
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(sendCommandResponse.statusCode).toBe(200);
    const sendCommandBody = sendCommandResponse.json() as {
      job: { id: string; terminalSessionId: string | null };
      terminalSession: { currentJobId: string | null; status: string };
    };
    expect(sendCommandBody.job.terminalSessionId).toBe(terminalSessionBody.terminalSession.id);
    expect(sendCommandBody.terminalSession.currentJobId).toBe(sendCommandBody.job.id);
    expect(sendCommandBody.terminalSession.status).toBe("running");

    const duplicateSendCommandResponse = await app.inject({
      headers: {
        ...authHeaders,
        "idempotency-key": "terminal-command-1",
      },
      method: "POST",
      payload: {
        command: "pwd",
      },
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
    });
    expect(duplicateSendCommandResponse.statusCode).toBe(200);
    const duplicateSendCommandBody = duplicateSendCommandResponse.json() as {
      job: { id: string };
      terminalSession: { currentJobId: string | null; status: string };
    };
    expect(duplicateSendCommandBody.job.id).toBe(sendCommandBody.job.id);
    expect(duplicateSendCommandBody.terminalSession.currentJobId).toBe(sendCommandBody.job.id);
    expect(duplicateSendCommandBody.terminalSession.status).toBe("running");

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

    const terminalEventsResponse = await app.inject({
      headers: authHeaders,
      method: "GET",
      url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/events`,
    });
    expect(terminalEventsResponse.statusCode).toBe(200);
    const terminalEventsBody = terminalEventsResponse.json() as {
      events: Array<{ eventType: string }>;
      jobs: Array<{ id: string }>;
      terminalSession: { id: string };
    };
    expect(terminalEventsBody.terminalSession.id).toBe(terminalSessionBody.terminalSession.id);
    expect(terminalEventsBody.jobs.some((job) => job.id === sendCommandBody.job.id)).toBe(true);
    expect(terminalEventsBody.events.some((event) => event.eventType === "terminal.command_accepted")).toBe(true);
    expect(terminalEventsBody.events.some((event) => event.eventType === "terminal.command_finished")).toBe(true);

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
      },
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
