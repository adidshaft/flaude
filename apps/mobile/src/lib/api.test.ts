import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionState = {
  authMethod: null,
  accessToken: "access-token",
  apiBaseUrl: "https://api.example",
  clearSession: vi.fn(),
  currentWorkspaceId: "workspace_1",
  deviceId: "device_1",
  refreshToken: "refresh-token",
  setSession: vi.fn(),
};

vi.mock("../state/session", () => ({
  useSessionStore: {
    getState: () => sessionState,
  },
}));

describe("mobile api delivery history", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    sessionState.clearSession.mockReset();
    sessionState.setSession.mockReset();
  });

  it("fetches delivery history for the selected workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        currentDeviceDeliveries: [
          {
            attempts: [
              {
                deliveryId: "delivery_1",
                deviceId: "device_1",
                errorMessage: null,
                finishedAt: null,
                id: "attempt_1",
                notificationId: "notification_1",
                outcome: "receipt_pending",
                provider: "expo",
                requestId: "ticket_1",
                response: {
                  receipt: {},
                },
                startedAt: "2026-03-30T00:00:01.000Z",
                userId: "user_1",
                workspaceId: "workspace_1",
              },
            ],
            delivery: {
              attemptCount: 1,
              createdAt: "2026-03-30T00:00:00.000Z",
              deliveredAt: null,
              deviceId: "device_1",
              id: "delivery_1",
              lastAttemptAt: "2026-03-30T00:00:01.000Z",
              lastError: null,
              lastResponse: {},
              notificationId: "notification_1",
              skippedAt: null,
              status: "receipt_pending",
              updatedAt: "2026-03-30T00:00:02.000Z",
              userId: "user_1",
              workspaceId: "workspace_1",
            },
            device: {
              appVersion: "1.0.0",
              createdAt: "2026-03-30T00:00:00.000Z",
              deviceId: "device_1",
              id: "device_row_1",
              lastSeenAt: "2026-03-30T00:00:00.000Z",
              locale: "en-US",
              platform: "android",
              pushTokenHint: "token...1234",
              revokedAt: null,
              updatedAt: "2026-03-30T00:00:00.000Z",
              userId: "user_1",
              workspaceId: "workspace_1",
            },
            notification: {
              body: "Build finished.",
              createdAt: "2026-03-30T00:00:00.000Z",
              entityId: "job_1",
              entityType: "job",
              id: "notification_1",
              kind: "job",
              payload: {},
              readAt: null,
              title: "Build complete",
              userId: "user_1",
              workspaceId: "workspace_1",
            },
          },
        ],
        workspaceDeliveries: [],
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchNotificationDeliveries("workspace_1", 7);

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/notification-deliveries?workspaceId=workspace_1&limit=7",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
    expect(result.currentDeviceDeliveries[0]?.delivery.status).toBe("receipt_pending");
    expect(result.currentDeviceDeliveries[0]?.attempts[0]?.outcome).toBe("receipt_pending");
  });

  it("fetches provider readiness with runtime mode", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        providers: [
          {
            credentialSource: "workspace_byok",
            label: "OpenAI GPT-5.4",
            modelId: "openai/gpt-5.4",
            providerId: "openai",
            readiness: {
              available: false,
              configured: false,
              credentialSource: "workspace_byok",
              environmentManagedAvailable: false,
              liveCallable: false,
              providerId: "openai",
              reasonCode: "workspace_key_configured_but_mock_mode",
              requestPath: "disabled",
              runtimeMode: "mock",
              summary: "Workspace BYOK is configured, but this Flaude environment is pinned to mock mode.",
              workspaceByokAvailable: true,
            },
            status: "disabled",
          },
        ],
        runtimeMode: "mock",
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchProviderCatalog("workspace_1");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/catalog/providers?workspaceId=workspace_1",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
    expect(result.runtimeMode).toBe("mock");
    expect(result.providers[0]?.readiness.reasonCode).toBe("workspace_key_configured_but_mock_mode");
  });

  it("fetches AI disclosure acknowledgements for a workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        acknowledgements: [
          {
            acknowledgedAt: "2026-04-02T00:00:10.000Z",
            credentialSource: "workspace_byok",
            firstAcknowledgedAt: "2026-04-02T00:00:10.000Z",
            id: "ack_openai",
            lastDeviceId: "device_1",
            modelId: "openai/gpt-5.4",
            modelLabel: "OpenAI GPT-5.4",
            providerId: "openai",
            providerLabel: "OpenAI",
            requestPath: "live",
            threadLabel: "Launch planning",
            userId: "user_1",
            workspaceId: "workspace_1",
          },
        ],
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchAiDisclosureAcknowledgements("workspace_1");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/workspaces/workspace_1/ai-disclosures",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
    expect(result.acknowledgements[0]?.providerId).toBe("openai");
  });

  it("acknowledges AI disclosure server-side for the active workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        acknowledgement: {
          acknowledgedAt: "2026-04-02T00:00:10.000Z",
          credentialSource: "workspace_byok",
          firstAcknowledgedAt: "2026-04-02T00:00:10.000Z",
          id: "ack_openai",
          lastDeviceId: "device_1",
          modelId: "openai/gpt-5.4",
          modelLabel: "OpenAI GPT-5.4",
          providerId: "openai",
          providerLabel: "OpenAI",
          requestPath: "live",
          threadLabel: "Launch planning",
          userId: "user_1",
          workspaceId: "workspace_1",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.acknowledgeAiDisclosure("workspace_1", {
      credentialSource: "workspace_byok",
      modelId: "openai/gpt-5.4",
      modelLabel: "OpenAI GPT-5.4",
      providerId: "openai",
      providerLabel: "OpenAI",
      requestPath: "live",
      threadLabel: "Launch planning",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/workspaces/workspace_1/ai-disclosures",
      expect.objectContaining({
        body: JSON.stringify({
          credentialSource: "workspace_byok",
          modelId: "openai/gpt-5.4",
          modelLabel: "OpenAI GPT-5.4",
          providerId: "openai",
          providerLabel: "OpenAI",
          requestPath: "live",
          threadLabel: "Launch planning",
        }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
        method: "POST",
      }),
    );
    expect(result.acknowledgement.lastDeviceId).toBe("device_1");
  });

  it("fetches admin runtime posture for the active workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        activation: {
          blockers: [],
          liveCallableProviderCount: 2,
          liveReady: true,
          managedProviderCount: 1,
          providers: [
            {
              credentialSource: "environment_managed",
              environmentManagedAvailable: true,
              liveCallable: true,
              providerId: "openai",
              reasonCode: "environment_ready",
              summary: "Platform-managed credentials are configured and ready for live requests.",
              workspaceByokAvailable: false,
            },
          ],
          riskSummary: {
            blockingActions: 0,
            criticalCount: 0,
            highOrHigherCount: 0,
            latestAt: null,
            windowHours: 24,
          },
          warnings: [],
          workspaceByokProviderCount: 0,
        },
        artifactStore: "gcs",
        database: {
          connectivityMode: "private_ip",
          driver: "postgres",
          remote: true,
        },
        execution: {
          adapterKind: "managed_vendor",
          allowlistEgressSupported: true,
          executorKind: "managed_vendor",
          postSpawnInputSupported: false,
          ptySupported: false,
          remoteServiceConfigured: true,
        },
        liveProviderTraffic: {
          ready: true,
          reasonCode: "cloud_nat_enabled",
          service: "worker",
          summary: "Live provider traffic uses VPC all-traffic egress with Cloud NAT enabled.",
          useVpcConnector: true,
          vpcEgress: "all-traffic",
        },
        rollout: {
          apiUseVpcConnector: true,
          apiVpcEgress: "private-ranges-only",
          cloudNatEnabled: true,
          imageReferenceMode: "digest",
          workerUseVpcConnector: true,
          workerVpcEgress: "all-traffic",
        },
        runtimeMode: "live",
        worker: "external",
        workspace: {
          id: "workspace_1",
          status: "active",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchAdminRuntimePosture("workspace_1");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/admin/workspaces/workspace_1/runtime-posture",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
    expect(result.liveProviderTraffic.reasonCode).toBe("cloud_nat_enabled");
    expect(result.activation.liveReady).toBe(true);
    expect(result.rollout.imageReferenceMode).toBe("digest");
  });

  it("updates thread-local chat controls without touching workspace-wide settings", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        chatSession: {
          conversationMode: "fast",
          id: "chat_1",
          modelId: "openai/gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Mobile lane",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.updateChatSession("chat_1", {
      conversationMode: "fast",
      modelId: "openai/gpt-5.4",
      providerId: "openai",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/chat/sessions/chat_1",
      expect.objectContaining({
        body: JSON.stringify({
          conversationMode: "fast",
          modelId: "openai/gpt-5.4",
          providerId: "openai",
        }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Content-Type": "application/json",
        }),
        method: "PATCH",
      }),
    );
    expect(result.chatSession.conversationMode).toBe("fast");
  });

  it("fetches a bounded workspace risk-event slice", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        riskEvents: [
          {
            acknowledgedAt: null,
            acknowledgedByUserId: null,
            action: "block",
            createdAt: "2026-03-31T00:00:00.000Z",
            id: "risk_1",
            jobId: null,
            reason: "Burst of suspicious jobs",
            resolvedAt: null,
            resolvedByUserId: null,
            resolutionNote: null,
            score: 82,
            severity: "critical",
            status: "open",
            userId: "user_1",
            workspaceId: "workspace_1",
          },
        ],
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    await api.fetchRiskEvents("workspace_1", 12, "active");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/admin/risk-events?workspaceId=workspace_1&limit=12&status=active",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
  });

  it("fetches workspace provider keys for operator review", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        providerKeys: [
          {
            createdAt: "2026-03-31T00:00:00.000Z",
            id: "provider_key_1",
            label: "Workspace OpenAI",
            providerId: "openai",
            secretHint: "sk-p...7890",
            updatedAt: "2026-03-31T00:05:00.000Z",
            userId: "user_1",
            workspaceId: "workspace_1",
          },
        ],
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchProviderKeys("workspace_1");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/provider-keys?workspaceId=workspace_1",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
    expect(result.providerKeys[0]?.updatedAt).toBe("2026-03-31T00:05:00.000Z");
  });

  it("fetches terminal sessions for the selected workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        terminalSessions: [
          {
            createdAt: "2026-04-01T00:00:00.000Z",
            currentJobId: "job_1",
            id: "terminal_1",
            lastCommandAt: "2026-04-01T00:01:00.000Z",
            projectId: "project_1",
            status: "running",
            title: "Project terminal",
            updatedAt: "2026-04-01T00:01:00.000Z",
            workspaceId: "workspace_1",
          },
        ],
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchTerminalSessions("workspace_1", { includeArchived: true, limit: 7 });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/terminal/sessions?workspaceId=workspace_1&includeArchived=true&limit=7",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
      }),
    );
    expect(result.terminalSessions[0]?.status).toBe("running");
  });

  it("submits a command to a terminal session with an idempotency key", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        job: {
          approvalState: "not_required",
          attemptCount: 0,
          chatSessionId: null,
          command: "git status",
          createdAt: "2026-04-01T00:01:00.000Z",
          errorCode: null,
          errorMessage: null,
          finishedAt: null,
          id: "job_1",
          lastHeartbeatAt: null,
          leaseExpiresAt: null,
          leaseOwner: null,
          modelId: null,
          payload: {},
          projectId: "project_1",
          providerId: null,
          requestedBy: "user_1",
          startedAt: null,
          status: "queued",
          terminalSessionId: "terminal_1",
          type: "sandbox_command",
          updatedAt: "2026-04-01T00:01:00.000Z",
          workspaceId: "workspace_1",
        },
        terminalSession: {
          createdAt: "2026-04-01T00:00:00.000Z",
          currentJobId: "job_1",
          id: "terminal_1",
          lastCommandAt: "2026-04-01T00:01:00.000Z",
          projectId: "project_1",
          status: "running",
          title: "Project terminal",
          updatedAt: "2026-04-01T00:01:00.000Z",
          workspaceId: "workspace_1",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.sendTerminalCommand(
      "terminal_1",
      {
        command: "git status",
        projectId: "project_1",
      },
      "terminal_cmd_1",
    );

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/terminal/sessions/terminal_1/commands",
      expect.objectContaining({
        body: JSON.stringify({
          command: "git status",
          projectId: "project_1",
        }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Idempotency-Key": "terminal_cmd_1",
        }),
        method: "POST",
      }),
    );
    expect(result.job.terminalSessionId).toBe("terminal_1");
    expect(result.terminalSession.currentJobId).toBe("job_1");
  });

  it("sends line input to a running terminal job with an idempotency key", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        accepted: true,
        job: {
          approvalState: "not_required",
          attemptCount: 0,
          chatSessionId: null,
          command: "read value",
          createdAt: "2026-04-01T00:01:00.000Z",
          errorCode: null,
          errorMessage: null,
          finishedAt: null,
          id: "job_1",
          lastHeartbeatAt: null,
          leaseExpiresAt: null,
          leaseOwner: null,
          modelId: null,
          payload: {
            remoteExecution: {
              acceptedAt: "2026-04-01T00:01:00.000Z",
              adapterKind: "managed_vendor",
              cancelDispatchedAt: null,
              cancelRequestedAt: null,
              cursor: 1,
              executionId: "remote_1",
              executorKind: "local_process",
              lastErrorCode: null,
              lastErrorMessage: null,
              lastPolledAt: null,
              remoteStatus: "running",
            },
          },
          projectId: "project_1",
          providerId: null,
          requestedBy: "user_1",
          startedAt: null,
          status: "running",
          terminalSessionId: "terminal_1",
          type: "sandbox_command",
          updatedAt: "2026-04-01T00:01:00.000Z",
          workspaceId: "workspace_1",
        },
        terminalInput: {
          mode: "line",
          pty: false,
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.sendJobInput(
      "job_1",
      {
        appendNewline: true,
        input: "hello",
      },
      "terminal_input_1",
    );

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/jobs/job_1/input",
      expect.objectContaining({
        body: JSON.stringify({
          appendNewline: true,
          input: "hello",
        }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Idempotency-Key": "terminal_input_1",
        }),
        method: "POST",
      }),
    );
    expect(result.accepted).toBe(true);
    expect(result.terminalInput.mode).toBe("line");
  });

  it("revokes a workspace provider key", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        providerKey: {
          id: "provider_key_1",
          label: "Workspace OpenAI",
          providerId: "openai",
          workspaceId: "workspace_1",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.revokeProviderKey("provider_key_1");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/provider-keys/provider_key_1",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
        method: "DELETE",
      }),
    );
    expect(result.providerKey.providerId).toBe("openai");
  });

  it("acknowledges a risk event with an optional note", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        riskEvent: {
          acknowledgedAt: "2026-03-31T00:01:00.000Z",
          acknowledgedByUserId: "user_1",
          action: "block",
          createdAt: "2026-03-31T00:00:00.000Z",
          id: "risk_1",
          jobId: null,
          reason: "Burst of suspicious jobs",
          resolvedAt: null,
          resolvedByUserId: null,
          resolutionNote: "Reviewed and acknowledged.",
          score: 82,
          severity: "critical",
          status: "acknowledged",
          userId: "user_1",
          workspaceId: "workspace_1",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.acknowledgeRiskEvent("risk_1", {
      resolutionNote: "Reviewed and acknowledged.",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/admin/risk-events/risk_1/acknowledge",
      expect.objectContaining({
        body: JSON.stringify({ resolutionNote: "Reviewed and acknowledged." }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Content-Type": "application/json",
        }),
        method: "POST",
      }),
    );
    expect(result.riskEvent.status).toBe("acknowledged");
  });

  it("resolves a risk event with an optional note", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        riskEvent: {
          acknowledgedAt: "2026-03-31T00:01:00.000Z",
          acknowledgedByUserId: "user_1",
          action: "block",
          createdAt: "2026-03-31T00:00:00.000Z",
          id: "risk_1",
          jobId: null,
          reason: "Burst of suspicious jobs",
          resolvedAt: "2026-03-31T00:04:00.000Z",
          resolvedByUserId: "user_1",
          resolutionNote: "False positive confirmed.",
          score: 82,
          severity: "critical",
          status: "resolved",
          userId: "user_1",
          workspaceId: "workspace_1",
        },
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.resolveRiskEvent("risk_1", {
      resolutionNote: "False positive confirmed.",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/admin/risk-events/risk_1/resolve",
      expect.objectContaining({
        body: JSON.stringify({ resolutionNote: "False positive confirmed." }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Content-Type": "application/json",
        }),
        method: "POST",
      }),
    );
    expect(result.riskEvent.status).toBe("resolved");
  });

  it("preserves structured API error codes for guarded actions", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        error: {
          code: "step_up_required",
          message: "Fresh step-up auth is required for this action.",
        },
      }),
      ok: false,
      status: 403,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    await expect(api.deploy("workspace_1", "project_1", "deploy_guarded")).rejects.toMatchObject({
      code: "step_up_required",
      message: "Fresh step-up auth is required for this action.",
      status: 403,
    });
  });

  it("clears the local session when refresh is unavailable", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    });
    sessionState.refreshToken = null as unknown as string;
    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    await expect(api.fetchMe()).rejects.toMatchObject({
      code: "auth_expired",
      status: 401,
    });
    expect(sessionState.clearSession).toHaveBeenCalledWith("Session expired. Sign in again to keep working.");
    sessionState.refreshToken = "refresh-token";
  });

  it("surfaces the refresh endpoint message when the session has expired", async () => {
    sessionState.refreshToken = "refresh-token";
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      })
      .mockResolvedValueOnce({
        json: async () => ({
          error: {
            message: "Refresh token is no longer valid.",
          },
        }),
        ok: false,
        status: 401,
      });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    await expect(api.fetchMe()).rejects.toMatchObject({
      code: "auth_expired",
      message: "Refresh token is no longer valid.",
      status: 401,
    });
    expect(sessionState.clearSession).toHaveBeenCalledWith("Refresh token is no longer valid.");
  });

  it("marks direct network failures as retryable connection issues", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValueOnce(new Error("Network request failed")) as never,
    );
    const { api } = await import("./api");

    await expect(api.fetchHealth()).rejects.toMatchObject({
      code: "network_unavailable",
      retryable: true,
    });
  });

  it("logs out the current session explicitly", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        ok: true,
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.logout();

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/auth/logout",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
        method: "POST",
      }),
    );
    expect(result.ok).toBe(true);
  });

  it("mints a scoped preview URL for artifact access", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        expiresAt: "2026-04-01T00:02:00.000Z",
        previewToken: "preview-token-1",
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchArtifactPreviewUrl("/v1/artifacts/artifact_1/content");

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/artifacts/artifact_1/access",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
        }),
        method: "POST",
      }),
    );
    expect(result.url).toBe("https://api.example/v1/artifacts/artifact_1/content?previewToken=preview-token-1");
  });

  it("parses successful auth responses only once", async () => {
    const json = vi.fn().mockResolvedValue({
      currentWorkspaceId: "workspace_1",
      tokens: {
        accessToken: "access-token-next",
        refreshToken: "refresh-token-next",
        sessionId: "session_1",
      },
      user: {
        email: "demo@flaude.app",
        id: "user_1",
        name: "Flaude Builder",
        role: "owner",
      },
      workspaces: [{ id: "workspace_1", name: "Workspace", status: "active" }],
    });
    const fetchImpl = vi.fn().mockResolvedValue({
      json,
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.login({
      deviceId: "device_1",
      email: "demo@flaude.app",
      password: "mobile-first",
    });

    expect(result.tokens.sessionId).toBe("session_1");
    expect(json).toHaveBeenCalledTimes(1);
  });

  it("deletes the current account with the active session", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({ ok: true }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.deleteAccount();

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/account",
      expect.objectContaining({
        method: "DELETE",
        headers: {
          Authorization: "Bearer access-token",
        },
      }),
    );
    expect(result.ok).toBe(true);
  });

  it("posts activation checkpoints against the current workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({ ok: true }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.trackActivationCheckpoint("workspace_1", {
      checkpoint: "workspace.activation_viewed",
      detail: "Viewed Home activation context.",
      surface: "Home",
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/workspaces/workspace_1/activation-events",
      expect.objectContaining({
        body: JSON.stringify({
          checkpoint: "workspace.activation_viewed",
          detail: "Viewed Home activation context.",
          surface: "Home",
        }),
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Content-Type": "application/json",
        }),
        method: "POST",
      }),
    );
    expect(result.ok).toBe(true);
  });
});
