import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FlaudeStore } from "@flaude/db";
import { createArtifactStore } from "@flaude/storage";
import { processNextJob } from "./index";

describe("@flaude/orchestrator", () => {
  it("threads execution policy details through sandbox command jobs", async () => {
    const events: Array<{ entityId: string; eventType: string; payload: Record<string, unknown> }> = [];
    const root = await mkdtemp(join(tmpdir(), "flaude-orchestrator-command-"));

    try {
      await mkdir(root, { recursive: true });

      let job: any = {
        approvalState: "not_required",
        chatSessionId: null,
        command: "echo hello",
        createdAt: new Date().toISOString(),
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_command_1",
        modelId: null,
        payload: {
          executionPolicy: {
            egress: {
              allowedHosts: [],
              mode: "deny_all",
              reason: "mobile_run_default",
            },
          },
          usageEntryId: "usage_1",
        },
        projectId: "project_1",
        providerId: null,
        requestedBy: "user_1",
        startedAt: null,
        status: "queued",
        type: "sandbox_command",
        updatedAt: new Date().toISOString(),
        workspaceId: "workspace_1",
      };

      const project = {
        createdAt: new Date().toISOString(),
        id: "project_1",
        name: "CLI Site",
        previewUrl: null,
        type: "website",
        workspaceId: "workspace_1",
      };

      const files = [
        {
          content: "<!doctype html><html><body>Preview</body></html>",
          id: "file_1",
          path: "index.html",
          projectId: "project_1",
          updatedAt: new Date().toISOString(),
        },
      ];

      const store = {
        appendEvent: async (event: { entityId: string; eventType: string; payload: Record<string, unknown> }) => {
          events.push(event);
        },
        claimNextQueuedJob: async () => job,
        createNotification: async () => undefined,
        createRiskEvent: async () => undefined,
        getJob: async () => job,
        getProject: async () => project,
        listProjectFiles: async () => files,
        settleUsageEntry: async () => undefined,
        updateJob: async (_id: string, input: Record<string, unknown>) => {
          job = { ...job, ...input };
          return job;
        },
      } as unknown as FlaudeStore;

      const processed = await processNextJob({
        artifactStore: createArtifactStore({
          localRoot: join(root, "objects"),
          mode: "local",
        }),
        encryptionSecret: "test-secret-123456789",
        executionConfig: { storageRoot: root },
        previewBasePath: "/v1",
        runtimeConfig: { forceMock: true },
        store,
      });

      expect(processed).toBe(true);
      const lifecycle = events.find((event) => event.eventType === "job.updated");
      expect(lifecycle?.payload).toMatchObject({
        adapterKind: "local_process",
        executionPolicy: {
          egress: {
            allowedHosts: [],
            mode: "deny_all",
            reason: "mobile_run_default",
          },
        },
        status: "succeeded",
        type: "sandbox_command",
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("emits lifecycle events with artifact manifest details for build jobs", async () => {
    const events: Array<{ entityId: string; eventType: string; payload: Record<string, unknown> }> = [];
    const notifications: Array<Record<string, unknown>> = [];
    const artifacts: Array<Record<string, unknown>> = [];
    const root = await mkdtemp(join(tmpdir(), "flaude-orchestrator-"));

    try {
      await mkdir(root, { recursive: true });

      let job: any = {
        approvalState: "not_required",
        chatSessionId: null,
        command: null,
        createdAt: new Date().toISOString(),
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_build_1",
        modelId: null,
        payload: { usageEntryId: "usage_1" },
        projectId: "project_1",
        providerId: null,
        requestedBy: "user_1",
        startedAt: null,
        status: "queued",
        type: "build",
        updatedAt: new Date().toISOString(),
        workspaceId: "workspace_1",
      };

      const project = {
        createdAt: new Date().toISOString(),
        id: "project_1",
        name: "Preview Site",
        previewUrl: null,
        type: "website",
        workspaceId: "workspace_1",
      };

      const files = [
        {
          content: "<!doctype html><html><body>Preview</body></html>",
          id: "file_1",
          path: "index.html",
          projectId: "project_1",
          updatedAt: new Date().toISOString(),
        },
      ];

      const store = {
        appendEvent: async (event: { entityId: string; eventType: string; payload: Record<string, unknown> }) => {
          events.push(event);
        },
        claimNextQueuedJob: async () => job,
        createArtifact: async (input: Record<string, unknown>) => {
          const artifact = {
            ...input,
            createdAt: new Date().toISOString(),
            id: `artifact_${artifacts.length + 1}`,
            metadata: input.metadata ?? {},
          };
          artifacts.push(artifact);
          return artifact;
        },
        createNotification: async (input: Record<string, unknown>) => {
          notifications.push(input);
        },
        createRiskEvent: async () => undefined,
        getJob: async () => job,
        getProject: async () => project,
        listProjectFiles: async () => files,
        settleUsageEntry: async () => undefined,
        updateJob: async (_id: string, input: Record<string, unknown>) => {
          job = { ...job, ...input };
          return job;
        },
        updateProjectPreview: async () => undefined,
      } as unknown as FlaudeStore;

      const processed = await processNextJob({
        artifactStore: createArtifactStore({
          localRoot: join(root, "objects"),
          mode: "local",
        }),
        encryptionSecret: "test-secret-123456789",
        executionConfig: { storageRoot: root },
        previewBasePath: "/v1",
        runtimeConfig: { forceMock: true },
        store,
      });

      expect(processed).toBe(true);
      expect(artifacts).toHaveLength(1);
      expect(notifications).toHaveLength(1);

      const lifecycle = events.find((event) => event.eventType === "job.updated");
      expect(lifecycle).toBeTruthy();
      expect(lifecycle?.payload).toMatchObject({
        artifactId: "artifact_1",
        artifactKind: "preview",
        previewUrl: "/v1/artifacts/artifact_1/content",
        status: "succeeded",
        type: "build",
      });

      const createdArtifact = artifacts[0] as {
        metadata: Record<string, unknown>;
      };
      expect(createdArtifact.metadata).toMatchObject({
        buildManifestPath: expect.stringContaining("artifact-manifest.json"),
        fileCount: 1,
        sourceDigest: expect.any(String),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
