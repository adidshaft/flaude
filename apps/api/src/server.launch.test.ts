import { describe, expect, it } from "vitest";
import { authHeader, createTestServer, waitFor } from "./test-helpers";

describe("Flaude launch safeguards", () => {
  it("enforces step-up, redaction, suspend controls, and artifact scoping", async () => {
    const app = await createTestServer();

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
      providerKey: { decryptedPreview: string; secretHint: string } | null;
    };
    expect(providerKeyBody.providerKey?.decryptedPreview).toBe("[REDACTED]");
    expect(providerKeyBody.providerKey?.secretHint).toContain("...");
    expect(providerKeyBody.providerKey?.secretHint?.startsWith("sk-")).toBe(true);

    const providerCatalogResponse = await app.inject({
      headers: authHeader(registerBody.tokens.accessToken),
      method: "GET",
      url: `/v1/catalog/providers?workspaceId=${registerBody.currentWorkspaceId}`,
    });
    expect(providerCatalogResponse.statusCode).toBe(200);
    const providerCatalogBody = providerCatalogResponse.json() as {
      providers: Array<{ credentialSource?: string; providerId: string; status: string }>;
    };
    expect(providerCatalogBody.providers.find((provider) => provider.providerId === "openai")).toMatchObject({
      credentialSource: "workspace_byok",
      status: "disabled",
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

    const artifactResponse = await app.inject({
      method: "GET",
      url: `/v1/artifacts/${projectBody.artifacts[0].id}/content?accessToken=${registerBody.tokens.accessToken}`,
    });
    expect(artifactResponse.statusCode).toBe(200);
    expect(artifactResponse.headers["content-type"]).toContain("text/html");
    expect(artifactResponse.body).toContain("Flaude");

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
  }, 20_000);
});
