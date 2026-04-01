import { describe, expect, it } from "vitest";
import { authHeader, createTestServer, type TestServer, waitFor } from "./test-helpers";

async function waitForJobStatus(
  app: TestServer,
  accessToken: string,
  jobId: string,
  status: string,
  timeoutMs = 10_000,
) {
  await waitFor(async () => {
    const jobResponse = await app.inject({
      headers: authHeader(accessToken),
      method: "GET",
      url: `/v1/jobs/${jobId}`,
    });
    if (jobResponse.statusCode !== 200) {
      return false;
    }

    const body = jobResponse.json() as { job: { status: string } };
    return body.job.status === status;
  }, timeoutMs);

  const jobResponse = await app.inject({
    headers: authHeader(accessToken),
    method: "GET",
    url: `/v1/jobs/${jobId}`,
  });
  expect(jobResponse.statusCode).toBe(200);
  return (jobResponse.json() as { job: { id: string; status: string } }).job;
}

async function fetchArtifactContent(app: TestServer, artifactId: string, previewUrl: string, accessToken: string) {
  const accessResponse = await app.inject({
    headers: authHeader(accessToken),
    method: "POST",
    url: `/v1/artifacts/${artifactId}/access`,
  });
  expect(accessResponse.statusCode).toBe(200);
  const accessBody = accessResponse.json() as { previewToken: string };

  const artifactResponse = await app.inject({
    method: "GET",
    url: `${previewUrl}?previewToken=${encodeURIComponent(accessBody.previewToken)}`,
  });
  expect(artifactResponse.statusCode).toBe(200);
  expect(artifactResponse.headers["content-type"]).toContain("text/html");
  return artifactResponse.body;
}

describe("Flaude testing guide backend coverage", () => {
  it("covers login, project editing, successful runs, overview, build/deploy content, and inbox flows", async () => {
    const app = await createTestServer();

    const registerResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "device_testing_guide_register",
        email: "demo@flaude.app",
        name: "Flaude Builder",
        password: "mobile-first",
      },
      url: "/v1/auth/register",
    });
    expect(registerResponse.statusCode).toBe(200);
    const registerBody = registerResponse.json() as {
      currentWorkspaceId: string;
      project: { id: string };
    };

    const loginResponse = await app.inject({
      method: "POST",
      payload: {
        deviceId: "testing-cli",
        email: "demo@flaude.app",
        password: "mobile-first",
      },
      url: "/v1/auth/login",
    });
    expect(loginResponse.statusCode).toBe(200);
    const loginBody = loginResponse.json() as {
      currentWorkspaceId: string;
      tokens: { accessToken: string };
      workspaces: Array<{ id: string; status: string }>;
    };
    expect(loginBody.currentWorkspaceId).toBe(registerBody.currentWorkspaceId);
    expect(loginBody.workspaces).toEqual([
      expect.objectContaining({
        id: registerBody.currentWorkspaceId,
        status: "active",
      }),
    ]);

    const accessToken = loginBody.tokens.accessToken;
    const headers = authHeader(accessToken);

    const initialOverviewResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/workspaces/${loginBody.currentWorkspaceId}/overview`,
    });
    expect(initialOverviewResponse.statusCode).toBe(200);
    expect(initialOverviewResponse.json()).toMatchObject({
      jobs: expect.any(Array),
      notifications: expect.any(Array),
      projects: expect.arrayContaining([
        expect.objectContaining({
          id: registerBody.project.id,
          name: "Starter Preview",
          type: "website",
        }),
      ]),
      usageSummary: expect.objectContaining({
        dailyBudgetCents: expect.any(Number),
        dailyTokenLimit: expect.any(Number),
      }),
      workspace: {
        id: loginBody.currentWorkspaceId,
        status: "active",
      },
    });

    const projectCreateResponse = await app.inject({
      headers: {
        ...headers,
        "idempotency-key": "testing-project-1",
      },
      method: "POST",
      payload: {
        name: "Testing Site",
        type: "website",
        workspaceId: loginBody.currentWorkspaceId,
      },
      url: "/v1/projects",
    });
    expect(projectCreateResponse.statusCode).toBe(200);
    const projectCreateBody = projectCreateResponse.json() as {
      project: { id: string; type: string; workspaceId: string };
    };
    expect(projectCreateBody.project).toMatchObject({
      type: "website",
      workspaceId: loginBody.currentWorkspaceId,
    });

    const seededFileResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/projects/${projectCreateBody.project.id}/files/content?path=${encodeURIComponent("index.html")}`,
    });
    expect(seededFileResponse.statusCode).toBe(200);
    expect(seededFileResponse.json()).toMatchObject({
      file: {
        path: "index.html",
      },
    });
    expect((seededFileResponse.json() as { file: { content: string } }).file.content).toContain(
      "Created from Flaude mobile.",
    );

    const updatedHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Testing Site</title>
  </head>
  <body>
    <main>
      <h1>Testing Site</h1>
      <p>Manual test build from Flaude.</p>
    </main>
  </body>
</html>`;

    const saveFileResponse = await app.inject({
      headers: {
        ...headers,
        "idempotency-key": "testing-project-file-1",
      },
      method: "POST",
      payload: {
        content: updatedHtml,
        path: "index.html",
      },
      url: `/v1/projects/${projectCreateBody.project.id}/files`,
    });
    expect(saveFileResponse.statusCode).toBe(200);

    const reloadedFileResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/projects/${projectCreateBody.project.id}/files/content?path=${encodeURIComponent("index.html")}`,
    });
    expect(reloadedFileResponse.statusCode).toBe(200);
    expect((reloadedFileResponse.json() as { file: { content: string } }).file.content).toContain(
      "Manual test build from Flaude.",
    );

    const refreshedOverviewResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/workspaces/${loginBody.currentWorkspaceId}/overview`,
    });
    expect(refreshedOverviewResponse.statusCode).toBe(200);
    const refreshedOverviewBody = refreshedOverviewResponse.json() as {
      notifications: Array<{ title: string }>;
      projects: Array<{ id: string; name: string }>;
    };
    expect(refreshedOverviewBody.projects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: projectCreateBody.project.id,
          name: "Testing Site",
        }),
      ]),
    );
    expect(refreshedOverviewBody.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Project created",
        }),
      ]),
    );

    const runResponse = await app.inject({
      headers: {
        ...headers,
        "idempotency-key": "testing-run-success-1",
      },
      method: "POST",
      payload: {
        command: "pwd",
        projectId: projectCreateBody.project.id,
        workspaceId: loginBody.currentWorkspaceId,
      },
      url: "/v1/runs",
    });
    expect(runResponse.statusCode).toBe(200);
    const runBody = runResponse.json() as { job: { id: string } };

    const completedRun = await waitForJobStatus(app, accessToken, runBody.job.id, "succeeded");
    expect(completedRun.id).toBe(runBody.job.id);

    const runEventsResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/jobs/${runBody.job.id}/events`,
    });
    expect(runEventsResponse.statusCode).toBe(200);
    const runEventsBody = runEventsResponse.json() as {
      events: Array<{ auditContext: Record<string, unknown>; eventType: string; payload: Record<string, unknown>; seq: number }>;
    };
    expect(runEventsBody.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ eventType: "job.started" }),
        expect.objectContaining({ eventType: "job.completed" }),
      ]),
    );
    expect(runEventsBody.events.map((event) => event.seq)).toEqual(
      [...runEventsBody.events.map((event) => event.seq)].sort((left, right) => left - right),
    );
    expect(
      runEventsBody.events.some(
        (event) =>
          event.eventType === "run.log" &&
          typeof event.payload.line === "string" &&
          event.payload.line.length > 0,
      ),
    ).toBe(true);
    expect(
      runEventsBody.events.some(
        (event) =>
          "executionPolicy" in event.payload || "manifestPath" in event.payload || "workspaceDir" in event.payload,
      ),
    ).toBe(false);
    const jobsResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/jobs?workspaceId=${loginBody.currentWorkspaceId}&limit=10`,
    });
    expect(jobsResponse.statusCode).toBe(200);
    expect(jobsResponse.json()).toMatchObject({
      jobs: expect.arrayContaining([
        expect.objectContaining({
          id: runBody.job.id,
          status: "succeeded",
        }),
      ]),
    });

    const stepUpResponse = await app.inject({
      headers,
      method: "POST",
      payload: {
        password: "mobile-first",
      },
      url: "/v1/auth/step-up",
    });
    expect(stepUpResponse.statusCode).toBe(200);

    const buildResponse = await app.inject({
      headers: {
        ...headers,
        "idempotency-key": "testing-build-1",
      },
      method: "POST",
      payload: {
        projectId: projectCreateBody.project.id,
        workspaceId: loginBody.currentWorkspaceId,
      },
      url: "/v1/builds",
    });
    expect(buildResponse.statusCode).toBe(200);
    const buildBody = buildResponse.json() as { job: { id: string } };
    await waitForJobStatus(app, accessToken, buildBody.job.id, "succeeded");

    const builtProjectResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/projects/${projectCreateBody.project.id}`,
    });
    expect(builtProjectResponse.statusCode).toBe(200);
    const builtProjectBody = builtProjectResponse.json() as {
      artifacts: Array<{ id: string; kind: string }>;
      project: { previewUrl: string | null };
    };
    expect(builtProjectBody.project.previewUrl).toBeTruthy();
    expect(builtProjectBody.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "preview",
        }),
      ]),
    );
    const buildPreviewContent = await fetchArtifactContent(
      app,
      builtProjectBody.artifacts[0]!.id,
      builtProjectBody.project.previewUrl!,
      accessToken,
    );
    expect(buildPreviewContent).toContain("Manual test build from Flaude.");

    const deployResponse = await app.inject({
      headers: {
        ...headers,
        "idempotency-key": "testing-deploy-1",
      },
      method: "POST",
      payload: {
        projectId: projectCreateBody.project.id,
        workspaceId: loginBody.currentWorkspaceId,
      },
      url: "/v1/deploys",
    });
    expect(deployResponse.statusCode).toBe(200);
    const deployBody = deployResponse.json() as { job: { id: string } };
    await waitForJobStatus(app, accessToken, deployBody.job.id, "succeeded");

    const deployedProjectResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/projects/${projectCreateBody.project.id}`,
    });
    expect(deployedProjectResponse.statusCode).toBe(200);
    const deployedProjectBody = deployedProjectResponse.json() as {
      artifacts: Array<{ id: string; kind: string }>;
      project: { previewUrl: string | null };
    };
    expect(deployedProjectBody.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "deploy",
        }),
        expect.objectContaining({
          kind: "preview",
        }),
      ]),
    );
    const deployPreviewContent = await fetchArtifactContent(
      app,
      deployedProjectBody.artifacts[0]!.id,
      deployedProjectBody.project.previewUrl!,
      accessToken,
    );
    expect(deployPreviewContent).toContain("Manual test build from Flaude.");

    const usageResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/usage/live?workspaceId=${loginBody.currentWorkspaceId}`,
    });
    expect(usageResponse.statusCode).toBe(200);
    const usageBody = usageResponse.json() as {
      breakdown: Array<{ category: string }>;
      entries: Array<{ category: string; status: string }>;
      reconciliation: { settledEntries: number };
    };
    expect(usageBody.reconciliation.settledEntries).toBeGreaterThan(0);
    expect(usageBody.breakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "run" }),
        expect.objectContaining({ category: "build" }),
        expect.objectContaining({ category: "deploy" }),
      ]),
    );
    expect(usageBody.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "run", status: "settled" }),
        expect.objectContaining({ category: "build", status: "settled" }),
        expect.objectContaining({ category: "deploy", status: "settled" }),
      ]),
    );

    const notificationsResponse = await app.inject({
      headers,
      method: "GET",
      url: `/v1/notifications?workspaceId=${loginBody.currentWorkspaceId}`,
    });
    expect(notificationsResponse.statusCode).toBe(200);
    const notificationsBody = notificationsResponse.json() as {
      notifications: Array<{ id: string; title: string }>;
    };
    expect(notificationsBody.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "Project created" }),
        expect.objectContaining({ title: "Build completed" }),
        expect.objectContaining({ title: "Deploy completed" }),
      ]),
    );

    const markReadResponse = await app.inject({
      headers,
      method: "POST",
      url: `/v1/notifications/${notificationsBody.notifications[0]!.id}/read`,
    });
    expect(markReadResponse.statusCode).toBe(200);
    expect(markReadResponse.json()).toMatchObject({ ok: true });
  }, 20_000);
});
