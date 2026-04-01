import { describe, expect, it } from "vitest";
import { authHeader, createTestServer, waitFor } from "./test-helpers";

describe("Flaude launch safeguards", () => {
  it("enforces step-up, redaction, suspend controls, and artifact scoping", async () => {
    const app = await createTestServer();

    const healthResponse = await app.inject({
      method: "GET",
      url: "/health",
    });
    expect(healthResponse.statusCode).toBe(200);
    expect(healthResponse.json()).toMatchObject({
      artifactStore: "local",
      database: {
        connectivityMode: "local",
        driver: "pglite",
        remote: false,
      },
      execution: {
        adapterKind: "local_process",
        allowlistEgressSupported: false,
        executorKind: "local_process",
        remoteServiceConfigured: false,
      },
      notifications: {
        receiptTracking: true,
      },
      runtimeMode: "mock",
      worker: "embedded",
    });

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_launch",
        email: "launch@example.com",
        name: "Launch Owner",
        password: "launch-safe",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      project: { id: string };
      tokens: { accessToken: string };
    };

    const unauthorizedDeploy = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(unauthorizedDeploy.statusCode).toBe(403);
    expect(unauthorizedDeploy.json()).toMatchObject({
      error: {
        code: "step_up_required",
      },
    });

    const stepUpResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        password: "launch-safe",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const runtimePostureResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(runtimePostureResponse.statusCode).toBe(200);
    expect(runtimePostureResponse.json()).toMatchObject({
      activation: {
        blockers: [
          {
            code: "runtime_mock_mode",
          },
          {
            code: "no_live_provider_credentials",
          },
        ],
        liveCallableProviderCount: 0,
        liveReady: false,
        managedProviderCount: 0,
        providers: [
          {
            providerId: "openai",
            reasonCode: "forced_mock_mode",
            workspaceByokAvailable: false,
          },
          {
            providerId: "anthropic",
            reasonCode: "forced_mock_mode",
          },
          {
            providerId: "gemini",
            reasonCode: "forced_mock_mode",
          },
        ],
        workspaceByokProviderCount: 0,
        riskSummary: {
          windowHours: 24,
        },
      },
      artifactStore: "local",
      liveProviderTraffic: {
        ready: false,
        reasonCode: "mock_mode",
        service: "api",
        useVpcConnector: false,
        vpcEgress: "none",
      },
      rollout: {
        apiUseVpcConnector: false,
        apiVpcEgress: "none",
        cloudNatEnabled: false,
        imageReferenceMode: "unknown",
        workerUseVpcConnector: false,
        workerVpcEgress: "none",
      },
      runtimeMode: "mock",
      worker: "embedded",
    });

    const boundedRiskEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&limit=12&status=all`,
    });
    expect(boundedRiskEventsResponse.statusCode).toBe(200);
    expect(boundedRiskEventsResponse.json()).toMatchObject({
      riskEvents: [],
    });

    const boundedAuditEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events?limit=12`,
    });
    expect(boundedAuditEventsResponse.statusCode).toBe(200);
    expect(boundedAuditEventsResponse.json()).toMatchObject({
      auditEvents: [],
      nextCursor: null,
    });

    const invalidRiskEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&limit=999&status=all`,
    });
    expect(invalidRiskEventsResponse.statusCode).toBe(400);
    expect(invalidRiskEventsResponse.json()).toMatchObject({
      error: {
        code: "risk_limit_invalid",
      },
    });

    const invalidAuditEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events?limit=999`,
    });
    expect(invalidAuditEventsResponse.statusCode).toBe(400);
    expect(invalidAuditEventsResponse.json()).toMatchObject({
      error: {
        code: "audit_limit_invalid",
      },
    });

    const invalidRiskStatusResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&status=stale`,
    });
    expect(invalidRiskStatusResponse.statusCode).toBe(400);
    expect(invalidRiskStatusResponse.json()).toMatchObject({
      error: {
        code: "risk_status_invalid",
      },
    });

    const invalidAuditEventTypeResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/audit-events?eventType=job.nope`,
    });
    expect(invalidAuditEventTypeResponse.statusCode).toBe(400);
    expect(invalidAuditEventTypeResponse.json()).toMatchObject({
      error: {
        code: "audit_event_type_invalid",
      },
    });

    const providerKeyResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        label: "Primary OpenAI key",
        providerId: "openai",
        secret: "sk-1234567890abcdef1234",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/provider-keys",
    });
    expect(providerKeyResponse.statusCode).toBe(200);
    const providerKeyBody = providerKeyResponse.json() as {
      providerKey: { decryptedPreview: string; id: string; secretHint: string } | null;
    };
    expect(providerKeyBody.providerKey?.decryptedPreview).toBe("[REDACTED]");
    expect(providerKeyBody.providerKey?.secretHint).toContain("...");
    expect(providerKeyBody.providerKey?.secretHint?.startsWith("sk-")).toBe(true);

    const listedProviderKeysResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/provider-keys?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(listedProviderKeysResponse.statusCode).toBe(200);
    expect(listedProviderKeysResponse.json()).toMatchObject({
      providerKeys: [
        {
          id: providerKeyBody.providerKey?.id,
          providerId: "openai",
        },
      ],
    });

    const mockModeByokRuntimePosture = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(mockModeByokRuntimePosture.statusCode).toBe(200);
    expect(mockModeByokRuntimePosture.json()).toMatchObject({
      activation: {
        blockers: [
          {
            code: "runtime_mock_mode",
          },
        ],
        liveCallableProviderCount: 0,
        liveReady: false,
        managedProviderCount: 0,
        providers: [
          {
            providerId: "openai",
            reasonCode: "workspace_key_configured_but_mock_mode",
            workspaceByokAvailable: true,
          },
          {
            providerId: "anthropic",
            reasonCode: "forced_mock_mode",
          },
          {
            providerId: "gemini",
            reasonCode: "forced_mock_mode",
          },
        ],
        workspaceByokProviderCount: 1,
      },
    });

    const providerCatalogResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/catalog/providers?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(providerCatalogResponse.statusCode).toBe(200);
    const providerCatalogBody = providerCatalogResponse.json() as {
      providers: Array<{
        credentialSource?: string;
        providerId: string;
        readiness?: { reasonCode?: string; runtimeMode?: string };
        status: string;
      }>;
      runtimeMode: string;
    };
    expect(providerCatalogBody.runtimeMode).toBe("mock");
    expect(providerCatalogBody.providers.find((provider) => provider.providerId === "openai")).toMatchObject({
      credentialSource: "workspace_byok",
      readiness: {
        reasonCode: "workspace_key_configured_but_mock_mode",
        runtimeMode: "mock",
      },
      status: "disabled",
    });

    const unavailableChatSessionResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        modelId: "openai/gpt-5.4",
        projectId: registerBody.project.id,
        providerId: "openai",
        title: "Blocked live session",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/chat/sessions",
    });
    expect(unavailableChatSessionResponse.statusCode).toBe(409);
    expect(unavailableChatSessionResponse.json()).toMatchObject({
      error: {
        code: "provider_unavailable",
        details: {
          modelId: "openai/gpt-5.4",
          providerId: "openai",
          readiness: {
            reasonCode: "workspace_key_configured_but_mock_mode",
          },
        },
      },
    });

    const revokedProviderKeyResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "DELETE",
      url: `/v1/provider-keys/${providerKeyBody.providerKey?.id}`,
    });
    expect(revokedProviderKeyResponse.statusCode).toBe(200);
    expect(revokedProviderKeyResponse.json()).toMatchObject({
      providerKey: {
        id: providerKeyBody.providerKey?.id,
        providerId: "openai",
        workspaceId: registerBody.currentWorkspaceId,
      },
    });

    const providerKeysAfterRevokeResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/provider-keys?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(providerKeysAfterRevokeResponse.statusCode).toBe(200);
    expect(providerKeysAfterRevokeResponse.json()).toMatchObject({
      providerKeys: [],
    });

    const mockModePostRevokeRuntimePosture = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(mockModePostRevokeRuntimePosture.statusCode).toBe(200);
    expect(mockModePostRevokeRuntimePosture.json()).toMatchObject({
      activation: {
        blockers: [
          {
            code: "runtime_mock_mode",
          },
          {
            code: "no_live_provider_credentials",
          },
        ],
        workspaceByokProviderCount: 0,
      },
    });

    const deviceRegistrationResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        locale: "en-IN",
        platform: "android",
        pushToken: "fcm-test-token-123456",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/devices/notifications",
    });
    expect(deviceRegistrationResponse.statusCode).toBe(200);
    expect(deviceRegistrationResponse.json()).toMatchObject({
      device: {
        deviceId: "device_launch",
        platform: "android",
        pushTokenHint: "fcm-te...3456",
        workspaceId: registerBody.currentWorkspaceId,
      },
    });

    const listDevicesResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: "/v1/devices/notifications",
    });
    expect(listDevicesResponse.statusCode).toBe(200);
    expect(listDevicesResponse.json()).toMatchObject({
      devices: [
        {
          deviceId: "device_launch",
          platform: "android",
        },
      ],
    });

    const revokeCurrentDeviceResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "DELETE",
      url: "/v1/devices/notifications/current",
    });
    expect(revokeCurrentDeviceResponse.statusCode).toBe(200);
    expect(revokeCurrentDeviceResponse.json()).toEqual({ ok: true });

    const listDevicesAfterRevokeResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: "/v1/devices/notifications",
    });
    expect(listDevicesAfterRevokeResponse.statusCode).toBe(200);
    expect(listDevicesAfterRevokeResponse.json()).toMatchObject({
      devices: [
        {
          deviceId: "device_launch",
          revokedAt: expect.any(String),
        },
      ],
    });

    const reRegisterDeviceResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        locale: "en-IN",
        platform: "android",
        pushToken: "fcm-test-token-654321",
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/devices/notifications",
    });
    expect(reRegisterDeviceResponse.statusCode).toBe(200);
    expect(reRegisterDeviceResponse.json()).toMatchObject({
      device: {
        deviceId: "device_launch",
        pushTokenHint: "fcm-te...4321",
        workspaceId: registerBody.currentWorkspaceId,
      },
    });

    const listDevicesAfterReregisterResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: "/v1/devices/notifications",
    });
    expect(listDevicesAfterReregisterResponse.statusCode).toBe(200);
    expect(listDevicesAfterReregisterResponse.json()).toMatchObject({
      devices: [
        {
          deviceId: "device_launch",
          pushTokenHint: "fcm-te...4321",
          revokedAt: null,
        },
      ],
    });

    const outsiderResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_outsider",
        email: "outsider@example.com",
        name: "Outsider",
        password: "launch-safe",
      },
      url: "/v1/auth/register",
    });
    expect(outsiderResponse.statusCode).toBe(200);
    const outsiderBody = outsiderResponse.json() as {
      tokens: { accessToken: string };
    };

    const outsiderSuspendResponse = await app.inject({
      headers: authHeader(outsiderBody.tokens.accessToken),
      method: "POST",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/suspend`,
    });
    expect(outsiderSuspendResponse.statusCode).toBe(403);
    expect(outsiderSuspendResponse.json()).toMatchObject({
      error: {
        code: "admin_forbidden",
      },
    });

    const outsiderRuntimePostureResponse = await app.inject({
      headers: authHeader(outsiderBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(outsiderRuntimePostureResponse.statusCode).toBe(403);
    expect(outsiderRuntimePostureResponse.json()).toMatchObject({
      error: {
        code: "admin_forbidden",
      },
    });

    const runResponse = await app.inject({
      headers: {
        ...authHeader(registerBody.tokens.accessToken),
        "idempotency-key": "run-cancel-1",
      },
      method: "POST",
      payload: {
        command: "sleep 5",
        projectId: registerBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/runs",
    });
    expect(runResponse.statusCode).toBe(200);
    const runBody = runResponse.json() as { job: { id: string } };

    const runDetailResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/jobs/${runBody.job.id}`,
    });
    expect(runDetailResponse.statusCode).toBe(200);
    const runDetailBody = runDetailResponse.json() as {
      job: {
        id: string;
        payload: {
          cancelRequestedAt: string | null;
          previewUrl: string | null;
          remoteExecution: Record<string, unknown> | null;
        };
      };
    };
    expect(runDetailBody).toMatchObject({
      job: {
        id: runBody.job.id,
        payload: {
          cancelRequestedAt: null,
          previewUrl: null,
          remoteExecution: null,
        },
      },
    });
    expect(runDetailBody.job.payload).not.toHaveProperty("executionPolicy");

    const cancelRunResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      url: `/v1/jobs/${runBody.job.id}/cancel`,
    });
    expect(cancelRunResponse.statusCode).toBe(200);
    const cancelRunBody = cancelRunResponse.json() as {
      job: {
        id: string;
        payload: Record<string, unknown>;
        status: string;
      };
    };
    expect(cancelRunBody.job.id).toBe(runBody.job.id);
    expect(["canceling", "canceled"]).toContain(cancelRunBody.job.status);

    await waitFor(async () => {
      const job = await app.inject({
        headers: authHeader(registerBody.tokens.accessToken),
        method: "GET",
        url: `/v1/jobs/${runBody.job.id}`,
      });
      const body = job.json() as { job: { status: string } };
      return body.job.status === "canceled";
    });

    const canceledRunEvents = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/jobs/${runBody.job.id}/events`,
    });
    expect(canceledRunEvents.statusCode).toBe(200);
    const canceledRunEventsBody = canceledRunEvents.json() as {
      events: Array<{ eventType: string }>;
    };
    if (cancelRunBody.job.status !== "canceled") {
      expect(canceledRunEventsBody.events.some((event) => event.eventType === "job.cancel_requested")).toBe(true);
    }
    expect(canceledRunEventsBody.events.some((event) => event.eventType === "job.canceled")).toBe(true);

    const deployResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(deployResponse.statusCode).toBe(200);
    const deployBody = deployResponse.json() as { job: { id: string } };

    await waitFor(async () => {
      const job = await app.inject({
        headers: authHeader(registerBody.tokens.accessToken),
        method: "GET",
        url: `/v1/jobs/${deployBody.job.id}`,
      });
      const body = job.json() as { job: { status: string } };
      return body.job.status === "succeeded";
    });

    const duplicateDeployResponse = await app.inject({
      headers: {
        ...authHeader(registerBody.tokens.accessToken),
        "idempotency-key": "deploy-launch-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(duplicateDeployResponse.statusCode).toBe(200);
    const duplicateDeployBody = duplicateDeployResponse.json() as { job: { id: string } };

    const repeatedDeployResponse = await app.inject({
      headers: {
        ...authHeader(registerBody.tokens.accessToken),
        "idempotency-key": "deploy-launch-1",
      },
      method: "POST",
      payload: {
        projectId: registerBody.project.id,
        workspaceId: registerBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(repeatedDeployResponse.statusCode).toBe(200);
    expect(repeatedDeployResponse.json()).toMatchObject({
      job: {
        id: duplicateDeployBody.job.id,
      },
    });

    const projectResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/projects/${registerBody.project.id}`,
    });
    expect(projectResponse.statusCode).toBe(200);
    const projectBody = projectResponse.json() as {
      artifacts: Array<{ id: string }>;
      project: { previewUrl: string | null };
    };
    expect(projectBody.project.previewUrl).toContain("/v1/artifacts/");
    expect(projectBody.artifacts.length).toBeGreaterThan(0);

    const previewAccessResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      url: `/v1/artifacts/${projectBody.artifacts[0].id}/access`,
    });
    expect(previewAccessResponse.statusCode).toBe(200);
    const previewAccessBody = previewAccessResponse.json() as { previewToken: string };

    const artifactResponse = await app.inject({
      method: "GET",
      url: `/v1/artifacts/${projectBody.artifacts[0].id}/content?previewToken=${previewAccessBody.previewToken}`,
    });
    expect(artifactResponse.statusCode).toBe(200);
    expect(artifactResponse.headers["content-type"]).toContain("text/html");
    expect(artifactResponse.body).toContain("Flaude");

    const legacyQueryArtifactResponse = await app.inject({
      method: "GET",
      url: `/v1/artifacts/${projectBody.artifacts[0].id}/content?accessToken=${registerBody.tokens.accessToken}`,
    });
    expect(legacyQueryArtifactResponse.statusCode).toBe(401);

    const notificationsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/notifications?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(notificationsResponse.statusCode).toBe(200);
    const notificationsBody = notificationsResponse.json() as {
      notifications: Array<{ id: string; title: string }>;
    };
    expect(notificationsBody.notifications.length).toBeGreaterThan(0);

    const markReadResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      url: `/v1/notifications/${notificationsBody.notifications[0].id}/read`,
    });
    expect(markReadResponse.statusCode).toBe(200);
    expect(markReadResponse.json()).toMatchObject({ ok: true });

    await waitFor(async () => {
      const deliveriesResponse = await app.inject({
        headers: authHeader(registerBody.tokens.accessToken),
        method: "GET",
        url: `/v1/notification-deliveries?workspaceId=${registerBody.currentWorkspaceId}&limit=10`,
      });
      if (deliveriesResponse.statusCode !== 200) {
        return false;
      }

      const deliveriesBody = deliveriesResponse.json() as {
        currentDeviceDeliveries: Array<{ delivery: { attemptCount: number; status: string } }>;
        workspaceDeliveries: Array<{ delivery: { attemptCount: number; status: string } }>;
      };
      return deliveriesBody.workspaceDeliveries.length > 0 && deliveriesBody.currentDeviceDeliveries.length > 0;
    });

    const deliveriesResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/notification-deliveries?workspaceId=${registerBody.currentWorkspaceId}&limit=10`,
    });
    expect(deliveriesResponse.statusCode).toBe(200);
    expect(deliveriesResponse.json()).toMatchObject({
      currentDeviceDeliveries: expect.arrayContaining([
        expect.objectContaining({
          delivery: expect.objectContaining({
            attemptCount: expect.any(Number),
            status: expect.any(String),
          }),
        }),
      ]),
      workspaceDeliveries: expect.arrayContaining([
        expect.objectContaining({
          delivery: expect.objectContaining({
            attemptCount: expect.any(Number),
          }),
        }),
      ]),
    });

    const usageResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/usage/live?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(usageResponse.statusCode).toBe(200);
    expect(usageResponse.json()).toMatchObject({
      breakdown: expect.any(Array),
      reconciliation: expect.objectContaining({
        pendingEntries: expect.any(Number),
        settledEntries: expect.any(Number),
      }),
      thresholds: expect.objectContaining({
        budgetState: expect.stringMatching(/healthy|warning|blocked/),
        tokenState: expect.stringMatching(/healthy|warning|blocked/),
      }),
    });
    const usageBody = usageResponse.json() as {
      entries: Array<{ category: string; metadata: Record<string, unknown>; status: string }>;
    };
    expect(
      usageBody.entries.some(
        (entry) =>
          entry.category === "deploy" &&
          entry.status === "settled" &&
          typeof entry.metadata.settlementSource === "string",
      ),
    ).toBe(true);

    const revokeDeviceResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "DELETE",
      url: "/v1/devices/notifications/current",
    });
    expect(revokeDeviceResponse.statusCode).toBe(200);
    expect(revokeDeviceResponse.json()).toMatchObject({ ok: true });

    const suspendResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/suspend`,
    });
    expect(suspendResponse.statusCode).toBe(200);

    const adminWorkspaceResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}`,
    });
    expect(adminWorkspaceResponse.statusCode).toBe(200);
    expect(adminWorkspaceResponse.json()).toMatchObject({
      workspace: {
        id: registerBody.currentWorkspaceId,
        status: "suspended",
      },
    });

    const suspendedOverview = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/overview`,
    });
    expect(suspendedOverview.statusCode).toBe(423);
    expect(suspendedOverview.json()).toMatchObject({
      error: {
        code: "workspace_suspended",
      },
    });

    const patchResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "PATCH",
      payload: {
        dailyBudgetCents: 4100,
        dailyTokenLimit: 610000,
        status: "active",
      },
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}`,
    });
    expect(patchResponse.statusCode).toBe(200);
    expect(patchResponse.json()).toMatchObject({
      workspace: {
        dailyBudgetCents: 4100,
        dailyTokenLimit: 610000,
        status: "active",
      },
    });

    const recoveredOverview = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/workspaces/${registerBody.currentWorkspaceId}/overview`,
    });
    expect(recoveredOverview.statusCode).toBe(200);
  }, 20_000);

  it("surfaces managed sandbox readiness honestly in health responses", async () => {
    const app = await createTestServer({
      enableEmbeddedWorker: false,
      executionConfig: {
        adapterKind: "managed_vendor",
        managedVendor: {
          allowlistEgressSupported: false,
          executorKind: "local_process",
          serviceUrl: "https://sandbox.internal",
          sharedSecret: "sandbox-shared-secret-123456",
        },
        storageRoot: "/tmp/flaude-managed-health",
      },
      providerConfig: {
        anthropicApiKey: undefined,
        forceMock: false,
        googleApiKey: undefined,
        openaiApiKey: "test-openai-key",
      },
      deploymentPosture: {
        apiUseVpcConnector: true,
        apiVpcEgress: "private-ranges-only",
        cloudNatEnabled: true,
        imageReferenceMode: "digest",
        workerUseVpcConnector: true,
        workerVpcEgress: "all-traffic",
      },
    });

    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      database: {
        connectivityMode: "local",
        driver: "pglite",
        remote: false,
      },
      execution: {
        adapterKind: "managed_vendor",
        allowlistEgressSupported: false,
        executorKind: "local_process",
        remoteServiceConfigured: true,
      },
      worker: "external",
    });

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_runtime_posture",
        email: "runtime@example.com",
        name: "Runtime Owner",
        password: "launch-safe",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
    };

    const stepUpResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        password: "launch-safe",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const seededRiskEvent = await (
      app as unknown as {
        store: {
          createRiskEvent: (input: {
            action: "observe" | "step_up" | "block" | "suspend";
            reason: string;
            score: number;
            severity: "low" | "medium" | "high" | "critical";
            userId: string;
            workspaceId: string;
          }) => Promise<{ id: string }>;
        };
      }
    ).store.createRiskEvent({
      action: "block",
      reason: "Manual rollout rehearsal finding.",
      score: 71,
      severity: "high",
      userId: "user_seeded",
      workspaceId: registerBody.currentWorkspaceId,
    });

    const runtimePostureResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(runtimePostureResponse.statusCode).toBe(200);
    expect(runtimePostureResponse.json()).toMatchObject({
      activation: {
        blockers: [],
        liveCallableProviderCount: 1,
        liveReady: true,
        managedProviderCount: 1,
        providers: [
          {
            providerId: "openai",
            reasonCode: "environment_ready",
          },
          {
            providerId: "anthropic",
            reasonCode: "rollout_disabled",
          },
          {
            providerId: "gemini",
            reasonCode: "rollout_disabled",
          },
        ],
        warnings: [
          {
            code: "recent_risk_events",
          },
        ],
        workspaceByokProviderCount: 0,
      },
      liveProviderTraffic: {
        ready: true,
        reasonCode: "cloud_nat_enabled",
        service: "worker",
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
    });

    const acknowledgeRiskEventResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        resolutionNote: "Reviewed during rollout rehearsal.",
      },
      url: `/v1/admin/risk-events/${seededRiskEvent.id}/acknowledge`,
    });
    expect(acknowledgeRiskEventResponse.statusCode).toBe(200);
    expect(acknowledgeRiskEventResponse.json()).toMatchObject({
      riskEvent: {
        acknowledgedByUserId: expect.any(String),
        id: seededRiskEvent.id,
        resolutionNote: "Reviewed during rollout rehearsal.",
        status: "acknowledged",
      },
    });

    const acknowledgedRiskEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&limit=5&status=acknowledged`,
    });
    expect(acknowledgedRiskEventsResponse.statusCode).toBe(200);
    expect(acknowledgedRiskEventsResponse.json()).toMatchObject({
      riskEvents: [
        {
          id: seededRiskEvent.id,
          resolutionNote: "Reviewed during rollout rehearsal.",
          status: "acknowledged",
        },
      ],
    });

    const activeRiskEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&limit=5&status=active`,
    });
    expect(activeRiskEventsResponse.statusCode).toBe(200);
    expect(activeRiskEventsResponse.json()).toMatchObject({
      riskEvents: [
        {
          id: seededRiskEvent.id,
          status: "acknowledged",
        },
      ],
    });

    const postAcknowledgeRuntimePosture = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(postAcknowledgeRuntimePosture.statusCode).toBe(200);
    expect(postAcknowledgeRuntimePosture.json()).toMatchObject({
      activation: {
        warnings: [
          {
            code: "recent_risk_events",
          },
        ],
      },
    });

    const resolveRiskEventResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "POST",
      payload: {
        resolutionNote: "False positive confirmed after rollout review.",
      },
      url: `/v1/admin/risk-events/${seededRiskEvent.id}/resolve`,
    });
    expect(resolveRiskEventResponse.statusCode).toBe(200);
    expect(resolveRiskEventResponse.json()).toMatchObject({
      riskEvent: {
        acknowledgedByUserId: expect.any(String),
        id: seededRiskEvent.id,
        resolvedByUserId: expect.any(String),
        resolutionNote: "False positive confirmed after rollout review.",
        status: "resolved",
      },
    });

    const resolvedRiskEventsResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/risk-events?workspaceId=${registerBody.currentWorkspaceId}&limit=5&status=resolved`,
    });
    expect(resolvedRiskEventsResponse.statusCode).toBe(200);
    expect(resolvedRiskEventsResponse.json()).toMatchObject({
      riskEvents: [
        {
          id: seededRiskEvent.id,
          status: "resolved",
        },
      ],
    });

    const postResolveRuntimePosture = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/admin/workspaces/${registerBody.currentWorkspaceId}/runtime-posture`,
    });
    expect(postResolveRuntimePosture.statusCode).toBe(200);
    expect(postResolveRuntimePosture.json()).toMatchObject({
      activation: {
        warnings: [],
      },
    });
  });
});
