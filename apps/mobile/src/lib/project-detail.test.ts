import { describe, expect, it } from "vitest";
import {
  addRecentProjectPath,
  buildProjectLocationModel,
  filterProjectFiles,
  getProjectActionLabel,
  getProjectPreviewState,
  getProjectQuickAccessPaths,
  getProjectRelatedJobs,
  pruneProjectFileDrafts,
  resolveProjectEditorContent,
  summarizeProjectFileMetadata,
  updateProjectFileDrafts,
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
      terminalSessionId: null,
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
      terminalSessionId: null,
      type: "deploy",
      updatedAt: "2026-03-30T00:02:00.000Z",
      workspaceId: "workspace_1",
    },
  ];

  it("filters and sorts project jobs by recency", () => {
    expect(getProjectRelatedJobs("project_1", projectJobs)[0]?.id).toBe("job_build");
  });

  it("keeps preview posture honest when preview is not yet ready", () => {
    expect(getProjectPreviewState({ previewUrl: null, type: "website" }, projectJobs)).toMatchObject({
      label: "building",
      tone: "warning",
    });
  });

  it("keeps preview posture honest when an older preview exists but a newer build is running", () => {
    expect(getProjectPreviewState({ previewUrl: "/v1/artifacts/artifact_1/content", type: "website" }, projectJobs)).toMatchObject({
      label: "preview updating",
      tone: "warning",
    });
  });

  it("adjusts build/deploy action labels from recent job state", () => {
    expect(getProjectActionLabel("build", projectJobs, "website")).toBe("Building...");
    expect(getProjectActionLabel("deploy", projectJobs, "website")).toBe("Deploy again");
  });

  it("keeps unsupported mobile-app actions blocked instead of waiting forever on preview", () => {
    expect(getProjectPreviewState({ previewUrl: null, type: "mobile-app" }, [])).toMatchObject({
      label: "preview unsupported",
      tone: "warning",
    });
    expect(getProjectActionLabel("build", [], "mobile-app")).toBe("Build unsupported");
    expect(getProjectActionLabel("deploy", [], "mobile-app")).toBe("Deploy unsupported");
  });

  it("tracks package-ready cloud-service projects honestly", () => {
    expect(getProjectPreviewState({ previewUrl: null, type: "cloud-service" }, [])).toMatchObject({
      label: "not packaged",
      tone: "neutral",
    });
    expect(getProjectPreviewState(
      { previewUrl: null, type: "cloud-service" },
      [
        {
          approvalState: "auto",
          attemptCount: 1,
          chatSessionId: null,
          command: null,
          createdAt: "2026-03-31T00:04:00.000Z",
          errorCode: null,
          errorMessage: null,
          finishedAt: "2026-03-31T00:05:00.000Z",
          id: "job_service_build",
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
          terminalSessionId: null,
          type: "build",
          updatedAt: "2026-03-31T00:05:00.000Z",
          workspaceId: "workspace_1",
        },
      ] as never,
    )).toMatchObject({
      label: "package ready",
      tone: "primary",
    });
    expect(getProjectActionLabel("build", [], "cloud-service")).toBe("Build package");
    expect(getProjectActionLabel("deploy", [], "cloud-service")).toBe("Create deploy package");
  });

  it("deduplicates recent project paths and keeps the newest selection first", () => {
    expect(
      addRecentProjectPath(["src/app.tsx", "src/index.ts", "src/app.tsx"], "src/index.ts"),
    ).toEqual(["src/index.ts", "src/app.tsx"]);
  });

  it("filters project files by filename or path fragments", () => {
    expect(
      filterProjectFiles(
        [
          { path: "app/index.tsx", updatedAt: "2026-03-31T00:00:00.000Z" },
          { path: "src/components/button.tsx", updatedAt: "2026-03-31T00:00:00.000Z" },
        ],
        "button src",
      ).map((file) => file.path),
    ).toEqual(["src/components/button.tsx"]);
  });

  it("preserves a local file draft instead of overwriting it with refreshed server content", () => {
    expect(
      resolveProjectEditorContent({
        fileDrafts: {
          "src/index.ts": "local draft",
        },
        path: "src/index.ts",
        serverContent: "fresh server content",
      }),
    ).toBe("local draft");
  });

  it("drops a file from local drafts after the content matches the server again", () => {
    expect(
      updateProjectFileDrafts({
        fileDrafts: {
          "src/index.ts": "draft",
          "src/app.tsx": "keep me",
        },
        nextContent: "server",
        path: "src/index.ts",
        serverContent: "server",
      }),
    ).toEqual({
      "src/app.tsx": "keep me",
    });
  });

  it("prunes deleted files out of persisted draft state", () => {
    expect(
      pruneProjectFileDrafts(
        {
          "src/index.ts": "keep",
          "src/removed.ts": "drop",
        },
        ["src/index.ts"],
      ),
    ).toEqual({
      "src/index.ts": "keep",
    });
  });

  it("builds quick access paths from selected, unsaved, and recent files", () => {
    expect(
      getProjectQuickAccessPaths({
        availablePaths: ["src/index.ts", "src/app.tsx", "README.md"],
        fileDrafts: { "src/app.tsx": "draft" },
        recentPaths: ["README.md", "src/index.ts"],
        selectedPath: "src/index.ts",
      }),
    ).toEqual(["src/index.ts", "src/app.tsx", "README.md"]);
  });

  it("summarizes file metadata for the editor lane", () => {
    expect(
      summarizeProjectFileMetadata({
        content: "line 1\nline 2",
        path: "src/index.ts",
        updatedAt: "2026-03-31T00:00:00.000Z",
      }),
    ).toMatchObject({
      directory: "src",
      extension: "ts",
      fileName: "index.ts",
      lineCount: 2,
    });
  });

  it("labels root-level project files as project root", () => {
    expect(
      summarizeProjectFileMetadata({
        content: "root file",
        path: "README.md",
        updatedAt: "2026-03-31T00:00:00.000Z",
      }),
    ).toMatchObject({
      directory: "project root",
      extension: "md",
      fileName: "README.md",
      lineCount: 1,
    });
  });

  it("explains project-root and command-focus truth without inventing a persistent cwd", () => {
    expect(
      buildProjectLocationModel({
        projectName: "Landing site",
        selectedPath: "src/components/Button.tsx",
      }),
    ).toMatchObject({
      activeFileLabel: "Button.tsx",
      directory: "src/components",
      projectRootLabel: "Landing site root",
    });
  });
});
