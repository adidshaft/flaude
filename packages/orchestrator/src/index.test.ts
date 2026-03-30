import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { FlaudeStore } from "@flaude/db";
import { createDenyAllExecutionPolicy } from "@flaude/execution";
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
        attemptCount: 1,
        chatSessionId: null,
        command: "echo hello",
        createdAt: new Date().toISOString(),
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_command_1",
        lastHeartbeatAt: null,
        leaseExpiresAt: new Date(Date.now() + 30_000).toISOString(),
        leaseOwner: "worker_default",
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
        claimNextRunnableJob: async () => ({
          claimedFromStatus: "queued",
          job,
        }),
        createNotification: async () => undefined,
        createRiskEvent: async () => undefined,
        getJob: async () => job,
        getProject: async () => project,
        listProjectFiles: async () => files,
        patchJobRemoteExecution: async () => job,
        renewJobLease: async () => true,
        settleUsageEntry: async () => undefined,
        updateClaimedJob: async (_id: string, _leaseOwner: string, _attemptCount: number, input: Record<string, unknown>) => {
          job = { ...job, ...input };
          return job;
        },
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
        attemptCount: 1,
        chatSessionId: null,
        command: null,
        createdAt: new Date().toISOString(),
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_build_1",
        lastHeartbeatAt: null,
        leaseExpiresAt: new Date(Date.now() + 30_000).toISOString(),
        leaseOwner: "worker_default",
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
        claimNextRunnableJob: async () => ({
          claimedFromStatus: "queued",
          job,
        }),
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
        patchJobRemoteExecution: async () => job,
        renewJobLease: async () => true,
        settleUsageEntry: async () => undefined,
        updateClaimedJob: async (_id: string, _leaseOwner: string, _attemptCount: number, input: Record<string, unknown>) => {
          job = { ...job, ...input };
          return job;
        },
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

  it("reclaims a canceling remote execution and finishes it as canceled", async () => {
    const events: Array<{ entityId: string; eventType: string; payload: Record<string, unknown> }> = [];
    const root = await mkdtemp(join(tmpdir(), "flaude-orchestrator-remote-reclaim-"));

    try {
      await mkdir(root, { recursive: true });

      let job: any = {
        approvalState: "not_required",
        attemptCount: 2,
        chatSessionId: null,
        command: "echo hello",
        createdAt: new Date().toISOString(),
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_remote_canceling",
        lastHeartbeatAt: null,
        leaseExpiresAt: new Date(Date.now() + 30_000).toISOString(),
        leaseOwner: "worker_recovered",
        modelId: null,
        payload: {
          cancelRequestedAt: "2026-03-31T00:00:00.000Z",
          executionPolicy: {
            egress: {
              allowedHosts: [],
              mode: "deny_all",
              reason: "mobile_run_default",
            },
          },
          remoteExecution: {
            acceptedAt: "2026-03-31T00:00:00.000Z",
            adapterKind: "managed_vendor",
            cancelDispatchedAt: null,
            cancelRequestedAt: "2026-03-31T00:00:00.000Z",
            cursor: 4,
            executionId: "remote_exec_1",
            executorKind: "local_process",
            lastErrorCode: null,
            lastErrorMessage: null,
            lastPolledAt: "2026-03-31T00:00:01.000Z",
            remoteStatus: "running",
          },
          usageEntryId: "usage_remote_1",
        },
        projectId: null,
        providerId: null,
        requestedBy: "user_1",
        startedAt: new Date().toISOString(),
        status: "canceling",
        type: "sandbox_command",
        updatedAt: new Date().toISOString(),
        workspaceId: "workspace_1",
      };

      const execute = vi.fn().mockImplementation(async (_config, _input, context) => {
        expect(context.resumeRemoteExecution).toMatchObject({
          cancelDispatchedAt: null,
          cursor: 4,
          executionId: "remote_exec_1",
        });
        expect(await Promise.resolve(context.shouldCancel?.())).toBe(true);
        await context.lifecycle?.onPoll?.({
          cursor: 5,
          executionId: "remote_exec_1",
          executorKind: "local_process",
          lastErrorCode: null,
          lastErrorMessage: null,
          lastPolledAt: new Date().toISOString(),
          remoteStatus: "running",
        });

        return {
          adapterKind: "managed_vendor",
          canceled: true,
          cleanupError: null,
          cleanupStatus: "completed",
          durationMs: 25,
          executorKind: "local_process",
          executionPolicy: createDenyAllExecutionPolicy("mobile_run_default"),
          exitCode: 137,
          logBytes: 0,
          manifestPath: join(root, "runs", "job_remote_canceling", "manifest.json"),
          timedOut: false,
          truncated: false,
          workingDirectory: join(root, "runs", "job_remote_canceling", "workspace"),
        };
      });

      const store = {
        appendEvent: async (event: { entityId: string; eventType: string; payload: Record<string, unknown> }) => {
          events.push(event);
        },
        claimNextRunnableJob: async () => ({
          claimedFromStatus: "canceling",
          job,
        }),
        createNotification: async () => undefined,
        createRiskEvent: async () => undefined,
        getJob: async () => job,
        getProject: async () => null,
        listProjectFiles: async () => [],
        patchJobRemoteExecution: async (_id: string, _leaseOwner: string, _attemptCount: number, update: Record<string, unknown>) => {
          const nextRemote = {
            ...job.payload.remoteExecution,
            ...update,
          };
          job = {
            ...job,
            payload: {
              ...job.payload,
              cancelRequestedAt: job.payload.cancelRequestedAt,
              remoteExecution: nextRemote,
            },
          };
          return job;
        },
        renewJobLease: async () => true,
        settleUsageEntry: async () => undefined,
        updateClaimedJob: async (_id: string, _leaseOwner: string, _attemptCount: number, input: Record<string, unknown>) => {
          job = {
            ...job,
            ...input,
            payload: input.payload ? { ...job.payload, ...input.payload } : job.payload,
          };
          return job;
        },
        updateJob: async (_id: string, input: Record<string, unknown>) => {
          job = {
            ...job,
            ...input,
            payload: input.payload ? { ...job.payload, ...input.payload } : job.payload,
          };
          return job;
        },
      } as unknown as FlaudeStore;

      const processed = await processNextJob({
        artifactStore: createArtifactStore({
          localRoot: join(root, "objects"),
          mode: "local",
        }),
        encryptionSecret: "test-secret-123456789",
        executionConfig: {
          adapter: {
            execute,
            kind: "managed_vendor",
          },
          adapterKind: "managed_vendor",
          storageRoot: root,
        },
        previewBasePath: "/v1",
        runtimeConfig: { forceMock: true },
        store,
        workerId: "worker_recovered",
      });

      expect(processed).toBe(true);
      expect(execute).toHaveBeenCalledTimes(1);
      expect(job.status).toBe("canceled");
      expect(job.payload.remoteExecution).toMatchObject({
        cursor: 5,
        executionId: "remote_exec_1",
        remoteStatus: "running",
      });
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventType: "job.updated",
            payload: expect.objectContaining({
              recovered: true,
              status: "canceling",
            }),
          }),
          expect.objectContaining({
            eventType: "job.canceled",
          }),
        ]),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
