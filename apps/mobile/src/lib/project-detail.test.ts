import { describe, expect, it } from "vitest";
import {
  getProjectActionLabel,
  getProjectPreviewState,
  getProjectRelatedJobs,
} from "./project-detail";

describe("project detail helpers", () => {
  const projectJobs = [
    {
      approvalState: "auto",
      attemptCount: 1,
      chatSessionId: null,
      command: null,
      createdAt: "2026-03-31T00:01:00.000Z",
      errorCode: null,
      errorMessage: null,
      finishedAt: null,
      id: "job_build",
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
      type: "build",
      updatedAt: "2026-03-31T00:01:00.000Z",
      workspaceId: "workspace_1",
    },
    {
      approvalState: "auto",
      attemptCount: 1,
      chatSessionId: null,
      command: null,
      createdAt: "2026-03-30T00:01:00.000Z",
      errorCode: null,
      errorMessage: null,
      finishedAt: "2026-03-30T00:02:00.000Z",
      id: "job_deploy",
      lastHeartbeatAt: null,
      leaseExpiresAt: null,
      leaseOwner: null,
      modelId: null,
      payload: {},
      projectId: "project_1",
      providerId: null,
      requestedBy: "user_1",
      startedAt: null,
      status: "succeeded",
      type: "deploy",
      updatedAt: "2026-03-30T00:02:00.000Z",
      workspaceId: "workspace_1",
    },
  ];

  it("filters and sorts project jobs by recency", () => {
    expect(getProjectRelatedJobs("project_1", projectJobs)[0]?.id).toBe("job_build");
  });

  it("keeps preview posture honest when preview is not yet ready", () => {
    expect(getProjectPreviewState({ previewUrl: null }, projectJobs)).toMatchObject({
      label: "building",
      tone: "warning",
    });
  });

  it("keeps preview posture honest when an older preview exists but a newer build is running", () => {
    expect(getProjectPreviewState({ previewUrl: "/v1/artifacts/artifact_1/content" }, projectJobs)).toMatchObject({
      label: "preview updating",
      tone: "warning",
    });
  });

  it("adjusts build/deploy action labels from recent job state", () => {
    expect(getProjectActionLabel("build", projectJobs)).toBe("Building...");
    expect(getProjectActionLabel("deploy", projectJobs)).toBe("Deploy again");
  });
});
