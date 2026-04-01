import { createServer, type IncomingMessage } from "node:http";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectFile } from "@flaude/contracts";
import {
  buildCloudServicePackage,
  buildStaticPreview,
  cleanupExecutionWorkspace,
  createAllowlistExecutionPolicy,
  createDenyAllExecutionPolicy,
  createDeployArtifact,
  executeSandboxCommand,
  materializeProjectWorkspace,
  sendManagedVendorExecutionInput,
} from "./index";

const tempRoots: string[] = [];

afterEach(async () => {
  while (tempRoots.length) {
    const root = tempRoots.pop();
    if (root) {
      await rm(root, { recursive: true, force: true });
    }
  }
});

async function makeTempRoot() {
  const root = await mkdtemp(join(tmpdir(), "flaude-execution-"));
  tempRoots.push(root);
  return root;
}

describe("@flaude/execution", () => {
  it("rejects files that escape the execution workspace", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };
    const files: ProjectFile[] = [
      {
        content: "escape",
        id: "file_escape",
        path: "../escape.txt",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    await expect(materializeProjectWorkspace(config, "job_escape", files)).rejects.toMatchObject({
      code: "policy_blocked",
    });
  });

  it("writes a run manifest and tears down the ephemeral workspace after command execution", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root, maxWallTimeMs: 10_000 };
    const files: ProjectFile[] = [
      {
        content: "<html><body>Hello</body></html>",
        id: "file_1",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    const result = await executeSandboxCommand(
      config,
      {
        command: "echo hello",
        executionPolicy: createDenyAllExecutionPolicy("user_command_default"),
        files,
        jobId: "job_echo",
        project: null,
        workspaceId: "workspace_1",
      },
      async () => {},
    );

    expect(result.exitCode).toBe(0);
    expect(result.cleanupStatus).toBe("completed");
    expect(result.cleanupError).toBeNull();
    expect(result.manifestPath).toContain(join("runs", "job_echo", "manifest.json"));
    await expect(stat(join(root, "runs", "job_echo", "workspace"))).rejects.toThrow();

    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      adapterKind: string;
      cleanupStatus: string;
      executorKind: string;
      executionPolicy: { egress: { mode: string } };
      status: string;
      workspaceId: string;
    };
    expect(manifest.adapterKind).toBe("local_process");
    expect(manifest.executorKind).toBe("local_process");
    expect(manifest.executionPolicy.egress.mode).toBe("deny_all");
    expect(manifest.status).toBe("succeeded");
    expect(manifest.cleanupStatus).toBe("completed");
    expect(manifest.workspaceId).toBe("workspace_1");
  });

  it("truncates local execution output when a safe command floods the log buffer", async () => {
    const root = await makeTempRoot();
    const config = {
      maxLogBytes: 512,
      maxWallTimeMs: 10_000,
      storageRoot: root,
    };
    const files: ProjectFile[] = Array.from({ length: 48 }, (_, index) => ({
      content: `file ${index}`,
      id: `file_${index}`,
      path: `src/deep/tree/file-${String(index).padStart(2, "0")}.txt`,
      projectId: "project_1",
      updatedAt: new Date().toISOString(),
    }));
    const logs: string[] = [];

    const result = await executeSandboxCommand(
      config,
      {
        command: "find .",
        executionPolicy: createDenyAllExecutionPolicy("user_command_default"),
        files,
        jobId: "job_output_flood",
        project: null,
        workspaceId: "workspace_1",
      },
      async (line) => {
        logs.push(line);
      },
    );

    expect(result.truncated).toBe(true);
    expect(result.cleanupStatus).toBe("completed");
    expect(logs.some((line) => line.includes("[log truncated after 512 bytes]"))).toBe(true);
    expect(result.logBytes).toBeGreaterThan(512);

    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      logBytes: number;
      status: string;
      truncated: boolean;
    };
    expect(manifest.truncated).toBe(true);
    expect(manifest.logBytes).toBeGreaterThan(512);
    expect(manifest.status).toBe("succeeded");
  });

  it("rejects allowlist egress on the local process runner", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };

    await expect(
      executeSandboxCommand(
        config,
        {
          command: "echo hello",
          executionPolicy: createAllowlistExecutionPolicy(["registry.npmjs.org"], "package_install"),
          files: [],
          jobId: "job_allowlist",
          project: null,
          workspaceId: "workspace_1",
        },
        async () => {},
      ),
    ).rejects.toMatchObject({
      code: "network_unavailable",
    });
  });

  it("fails closed when the managed adapter is requested but unavailable", async () => {
    const root = await makeTempRoot();

    await expect(
      executeSandboxCommand(
        {
          adapterKind: "managed_vendor",
          storageRoot: root,
        },
        {
          command: "echo hello",
          executionPolicy: createDenyAllExecutionPolicy("managed_vendor_default"),
          files: [],
          jobId: "job_managed_unavailable",
          project: null,
          workspaceId: "workspace_1",
        },
        async () => {},
      ),
    ).rejects.toMatchObject({
      code: "adapter_unavailable",
    });
  });

  it("dispatches to an explicitly configured managed adapter", async () => {
    const root = await makeTempRoot();
    const execute = vi.fn().mockResolvedValue({
      adapterKind: "managed_vendor",
      canceled: false,
      cleanupError: null,
      cleanupStatus: "completed",
      durationMs: 12,
      executorKind: "managed_vendor",
      executionPolicy: createDenyAllExecutionPolicy("managed_vendor_default"),
      exitCode: 0,
      logBytes: 0,
      manifestPath: join(root, "managed-manifest.json"),
      timedOut: false,
      truncated: false,
      workingDirectory: join(root, "managed-workdir"),
    });

    const result = await executeSandboxCommand(
      {
        adapter: {
          execute,
          kind: "managed_vendor",
        },
        adapterKind: "managed_vendor",
        managedVendor: {
          allowlistEgressSupported: true,
          executorKind: "managed_vendor",
          serviceUrl: "https://sandbox.example.com",
          sharedSecret: "sandbox-shared-secret-123456",
        },
        storageRoot: root,
      },
      {
        command: "echo hello",
        executionPolicy: createDenyAllExecutionPolicy("managed_vendor_default"),
        files: [],
        jobId: "job_managed_dispatch",
        project: null,
        workspaceId: "workspace_1",
      },
      async () => {},
    );

    expect(result.adapterKind).toBe("managed_vendor");
    expect(result.executorKind).toBe("managed_vendor");
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("fails closed when package-manager commands do not have explicit allowlist egress", async () => {
    const root = await makeTempRoot();
    const execute = vi.fn();

    await expect(
      executeSandboxCommand(
        {
          adapter: {
            execute,
            kind: "managed_vendor",
          },
          adapterKind: "managed_vendor",
          managedVendor: {
            allowlistEgressSupported: true,
            executorKind: "managed_vendor",
            serviceUrl: "https://sandbox.example.com",
            sharedSecret: "sandbox-shared-secret-123456",
          },
          storageRoot: root,
        },
        {
          command: "pnpm install",
          executionPolicy: createDenyAllExecutionPolicy("managed_vendor_default"),
          files: [],
          jobId: "job_package_manager_without_allowlist",
          project: null,
          workspaceId: "workspace_1",
        },
        async () => {},
      ),
    ).rejects.toMatchObject({
      code: "network_unavailable",
    });

    expect(execute).not.toHaveBeenCalled();
  });

  it("dispatches managed vendor executions through the remote sandbox service", async () => {
    const root = await makeTempRoot();
    const requests: Array<{ method?: string; url?: string }> = [];
    const lifecycleUpdates: Array<Record<string, unknown>> = [];
    let pollCount = 0;
    const server = createServer((request, response) => {
      requests.push({ method: request.method, url: request.url });
      if (request.method === "POST" && request.url === "/v1/executions") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            execution: {
              allowlistEgressSupported: false,
              executorKind: "local_process",
              id: "job_remote",
              status: "running",
            },
          }),
        );
        return;
      }

      if (request.method === "GET" && request.url?.startsWith("/v1/executions/job_remote")) {
        pollCount += 1;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify(
            pollCount === 1
              ? {
                  execution: {
                    allowlistEgressSupported: false,
                    executorKind: "local_process",
                    id: "job_remote",
                    status: "running",
                  },
                  logs: ["remote log line"],
                  nextCursor: 1,
                }
              : {
                  execution: {
                    allowlistEgressSupported: false,
                    executorKind: "local_process",
                    id: "job_remote",
                    status: "succeeded",
                  },
                  logs: [],
                  nextCursor: 1,
                  result: {
                    adapterKind: "local_process",
                    canceled: false,
                    cleanupError: null,
                    cleanupStatus: "completed",
                    durationMs: 14,
                    executorKind: "local_process",
                    executionPolicy: createDenyAllExecutionPolicy("remote_default"),
                    exitCode: 0,
                    logBytes: 16,
                    manifestPath: join(root, "runs", "job_remote", "manifest.json"),
                    timedOut: false,
                    truncated: false,
                    workingDirectory: join(root, "runs", "job_remote", "workspace"),
                  },
                },
          ),
        );
        return;
      }

      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
    });

    const address = await new Promise<{ port: number }>((resolvePromise, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        resolvePromise(server.address() as { port: number });
      });
    });

    try {
      const logs: string[] = [];
      const result = await executeSandboxCommand(
        {
          adapterKind: "managed_vendor",
          managedVendor: {
            allowlistEgressSupported: false,
            executorKind: "local_process",
            pollIntervalMs: 1,
            requestTimeoutMs: 5_000,
            serviceUrl: `http://127.0.0.1:${address.port}`,
            sharedSecret: "sandbox-shared-secret-123456",
          },
          storageRoot: root,
        },
        {
          command: "echo hello",
          executionPolicy: createDenyAllExecutionPolicy("remote_default"),
          files: [],
          jobId: "job_remote",
          project: null,
          workspaceId: "workspace_1",
        },
        async (line) => {
          logs.push(line);
        },
        undefined,
        {
          lifecycle: {
            onAccepted: async (journal) => {
              lifecycleUpdates.push({ phase: "accepted", ...journal });
            },
            onPoll: async (update) => {
              lifecycleUpdates.push({ phase: "poll", ...update });
            },
          },
        },
      );

      expect(result.adapterKind).toBe("managed_vendor");
      expect(result.executorKind).toBe("local_process");
      expect(logs).toContain("remote log line");
      expect(requests.map((request) => `${request.method}:${request.url}`)).toEqual([
        "POST:/v1/executions",
        "GET:/v1/executions/job_remote?cursor=0",
        "GET:/v1/executions/job_remote?cursor=1",
      ]);
      expect(lifecycleUpdates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            acceptedAt: expect.any(String),
            executionId: "job_remote",
            phase: "accepted",
            remoteStatus: "running",
          }),
          expect.objectContaining({
            cursor: 1,
            executionId: "job_remote",
            phase: "poll",
            remoteStatus: "running",
          }),
          expect.objectContaining({
            cursor: 1,
            executionId: "job_remote",
            phase: "poll",
            remoteStatus: "succeeded",
          }),
        ]),
      );
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("dispatches managed vendor post-spawn input through the remote sandbox service", async () => {
    const root = await makeTempRoot();
    const requests: Array<{ body: string; method?: string; url?: string }> = [];
    const readBody = async (request: IncomingMessage) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks).toString("utf8");
    };
    const server = createServer(async (request, response) => {
      const body = request.method === "POST" ? await readBody(request) : "";
      requests.push({ body, method: request.method, url: request.url });

      if (request.method === "POST" && request.url === "/v1/executions/job_remote_input/input") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            accepted: true,
            execution: {
              allowlistEgressSupported: false,
              executorKind: "local_process",
              id: "job_remote_input",
              status: "running",
            },
            nextCursor: 2,
          }),
        );
        return;
      }

      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
    });

    const address = await new Promise<{ port: number }>((resolvePromise, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        resolvePromise(server.address() as { port: number });
      });
    });

    try {
      const result = await sendManagedVendorExecutionInput(
        {
          allowlistEgressSupported: false,
          executorKind: "local_process",
          pollIntervalMs: 1,
          requestTimeoutMs: 5_000,
          serviceUrl: `http://127.0.0.1:${address.port}`,
          sharedSecret: "sandbox-shared-secret-123456",
        },
        "job_remote_input",
        {
          appendNewline: true,
          input: "hello",
          inputId: "stdin_1",
        },
      );

      expect(result.accepted).toBe(true);
      expect(requests).toEqual([
        expect.objectContaining({
          body: JSON.stringify({
            appendNewline: true,
            input: "hello",
            inputId: "stdin_1",
          }),
          method: "POST",
          url: "/v1/executions/job_remote_input/input",
        }),
      ]);
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("resumes managed vendor polling from persisted remote execution state without creating a second run", async () => {
    const root = await makeTempRoot();
    const requests: Array<{ method?: string; url?: string }> = [];
    const lifecycleUpdates: Array<Record<string, unknown>> = [];
    let pollCount = 0;
    const server = createServer((request, response) => {
      requests.push({ method: request.method, url: request.url });

      if (request.method === "GET" && request.url?.startsWith("/v1/executions/job_remote_resume")) {
        pollCount += 1;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify(
            pollCount === 1
              ? {
                  execution: {
                    allowlistEgressSupported: false,
                    executorKind: "local_process",
                    id: "job_remote_resume",
                    status: "running",
                  },
                  logs: ["resumed remote log"],
                  nextCursor: 5,
                }
              : {
                  execution: {
                    allowlistEgressSupported: false,
                    executorKind: "local_process",
                    id: "job_remote_resume",
                    status: "succeeded",
                  },
                  logs: [],
                  nextCursor: 5,
                  result: {
                    adapterKind: "local_process",
                    canceled: false,
                    cleanupError: null,
                    cleanupStatus: "completed",
                    durationMs: 11,
                    executorKind: "local_process",
                    executionPolicy: createDenyAllExecutionPolicy("remote_default"),
                    exitCode: 0,
                    logBytes: 18,
                    manifestPath: join(root, "runs", "job_remote_resume", "manifest.json"),
                    timedOut: false,
                    truncated: false,
                    workingDirectory: join(root, "runs", "job_remote_resume", "workspace"),
                  },
                },
          ),
        );
        return;
      }

      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
    });

    const address = await new Promise<{ port: number }>((resolvePromise, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        resolvePromise(server.address() as { port: number });
      });
    });

    try {
      const logs: string[] = [];
      const result = await executeSandboxCommand(
        {
          adapterKind: "managed_vendor",
          managedVendor: {
            allowlistEgressSupported: false,
            executorKind: "local_process",
            pollIntervalMs: 1,
            requestTimeoutMs: 5_000,
            serviceUrl: `http://127.0.0.1:${address.port}`,
            sharedSecret: "sandbox-shared-secret-123456",
          },
          storageRoot: root,
        },
        {
          command: "echo hello",
          executionPolicy: createDenyAllExecutionPolicy("remote_default"),
          files: [],
          jobId: "job_remote_resume",
          project: null,
          workspaceId: "workspace_1",
        },
        async (line) => {
          logs.push(line);
        },
        undefined,
        {
          lifecycle: {
            onPoll: async (update) => {
              lifecycleUpdates.push(update);
            },
          },
          resumeRemoteExecution: {
            cancelDispatchedAt: null,
            cursor: 4,
            executionId: "job_remote_resume",
          },
        },
      );

      expect(result.adapterKind).toBe("managed_vendor");
      expect(logs).toContain("resumed remote log");
      expect(requests.map((request) => `${request.method}:${request.url}`)).toEqual([
        "GET:/v1/executions/job_remote_resume?cursor=4",
        "GET:/v1/executions/job_remote_resume?cursor=5",
      ]);
      expect(lifecycleUpdates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            cursor: 5,
            executionId: "job_remote_resume",
            remoteStatus: "running",
          }),
          expect.objectContaining({
            cursor: 5,
            executionId: "job_remote_resume",
            remoteStatus: "succeeded",
          }),
        ]),
      );
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("retries remote cancel until the sandbox confirms dispatch", async () => {
    const root = await makeTempRoot();
    const requests: Array<{ method?: string; url?: string }> = [];
    const cancelUpdates: Array<Record<string, unknown>> = [];
    let pollCount = 0;
    let cancelAttempts = 0;
    const server = createServer((request, response) => {
      requests.push({ method: request.method, url: request.url });

      if (request.method === "POST" && request.url === "/v1/executions") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            execution: {
              allowlistEgressSupported: false,
              executorKind: "local_process",
              id: "job_remote_cancel_retry",
              status: "running",
            },
          }),
        );
        return;
      }

      if (request.method === "POST" && request.url === "/v1/executions/job_remote_cancel_retry/cancel") {
        cancelAttempts += 1;
        if (cancelAttempts === 1) {
          response.writeHead(500, { "content-type": "application/json" });
          response.end(JSON.stringify({ error: { code: "temporary_failure", message: "retry cancel" } }));
          return;
        }

        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            execution: {
              allowlistEgressSupported: false,
              executorKind: "local_process",
              id: "job_remote_cancel_retry",
              status: "running",
            },
          }),
        );
        return;
      }

      if (request.method === "GET" && request.url?.startsWith("/v1/executions/job_remote_cancel_retry")) {
        pollCount += 1;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify(
            pollCount < 3
              ? {
                  execution: {
                    allowlistEgressSupported: false,
                    executorKind: "local_process",
                    id: "job_remote_cancel_retry",
                    status: "running",
                  },
                  logs: [],
                  nextCursor: 0,
                }
              : {
                  execution: {
                    allowlistEgressSupported: false,
                    executorKind: "local_process",
                    id: "job_remote_cancel_retry",
                    status: "canceled",
                  },
                  logs: [],
                  nextCursor: 0,
                  result: {
                    adapterKind: "local_process",
                    canceled: true,
                    cleanupError: null,
                    cleanupStatus: "completed",
                    durationMs: 20,
                    executorKind: "local_process",
                    executionPolicy: createDenyAllExecutionPolicy("remote_default"),
                    exitCode: 137,
                    logBytes: 0,
                    manifestPath: join(root, "runs", "job_remote_cancel_retry", "manifest.json"),
                    timedOut: false,
                    truncated: false,
                    workingDirectory: join(root, "runs", "job_remote_cancel_retry", "workspace"),
                  },
                },
          ),
        );
        return;
      }

      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
    });

    const address = await new Promise<{ port: number }>((resolvePromise, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        resolvePromise(server.address() as { port: number });
      });
    });

    try {
      const result = await executeSandboxCommand(
        {
          adapterKind: "managed_vendor",
          managedVendor: {
            allowlistEgressSupported: false,
            executorKind: "local_process",
            pollIntervalMs: 1,
            requestTimeoutMs: 5_000,
            serviceUrl: `http://127.0.0.1:${address.port}`,
            sharedSecret: "sandbox-shared-secret-123456",
          },
          storageRoot: root,
        },
        {
          command: "echo hello",
          executionPolicy: createDenyAllExecutionPolicy("remote_default"),
          files: [],
          jobId: "job_remote_cancel_retry",
          project: null,
          workspaceId: "workspace_1",
        },
        async () => {},
        async () => true,
        {
          lifecycle: {
            onCancelSent: async (update) => {
              cancelUpdates.push(update);
            },
          },
        },
      );

      expect(result.canceled).toBe(true);
      expect(cancelAttempts).toBe(2);
      expect(cancelUpdates).toEqual([
        expect.objectContaining({
          cancelDispatchedAt: expect.any(String),
          executionId: "job_remote_cancel_retry",
        }),
      ]);
      expect(requests.map((request) => `${request.method}:${request.url}`)).toEqual([
        "POST:/v1/executions",
        "POST:/v1/executions/job_remote_cancel_retry/cancel",
        "GET:/v1/executions/job_remote_cancel_retry?cursor=0",
        "POST:/v1/executions/job_remote_cancel_retry/cancel",
        "GET:/v1/executions/job_remote_cancel_retry?cursor=0",
        "GET:/v1/executions/job_remote_cancel_retry?cursor=0",
      ]);
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("attaches a bearer token when the managed sandbox requires service identity", async () => {
    const root = await makeTempRoot();
    const observedAuthHeaders: string[] = [];
    let pollCount = 0;
    const server = createServer((request, response) => {
      observedAuthHeaders.push(String(request.headers.authorization ?? ""));

      if (request.headers.authorization !== "Bearer fake-sandbox-token") {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: { code: "unauthorized", message: "missing identity token" } }));
        return;
      }

      if (request.method === "POST" && request.url === "/v1/executions") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            execution: {
              allowlistEgressSupported: false,
              executorKind: "local_process",
              id: "job_remote_auth",
              status: "running",
            },
          }),
        );
        return;
      }

      if (request.method === "GET" && request.url?.startsWith("/v1/executions/job_remote_auth")) {
        pollCount += 1;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            execution: {
              allowlistEgressSupported: false,
              executorKind: "local_process",
              id: "job_remote_auth",
              status: pollCount === 1 ? "running" : "succeeded",
            },
            nextCursor: 0,
            result:
              pollCount === 1
                ? null
                : {
                    adapterKind: "local_process",
                    canceled: false,
                    cleanupError: null,
                    cleanupStatus: "completed",
                    durationMs: 9,
                    executorKind: "local_process",
                    executionPolicy: createDenyAllExecutionPolicy("remote_default"),
                    exitCode: 0,
                    logBytes: 0,
                    manifestPath: join(root, "runs", "job_remote_auth", "manifest.json"),
                    timedOut: false,
                    truncated: false,
                    workingDirectory: join(root, "runs", "job_remote_auth", "workspace"),
                  },
          }),
        );
        return;
      }

      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { code: "not_found", message: "not found" } }));
    });

    const address = await new Promise<{ port: number }>((resolvePromise, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        resolvePromise(server.address() as { port: number });
      });
    });

    try {
      const result = await executeSandboxCommand(
        {
          adapterKind: "managed_vendor",
          managedVendor: {
            identityTokenAudience: "https://flaude-sandbox-123.us-central1.run.app",
            identityTokenProvider: async () => "fake-sandbox-token",
            pollIntervalMs: 1,
            requestTimeoutMs: 5_000,
            serviceUrl: `http://127.0.0.1:${address.port}`,
            sharedSecret: "sandbox-shared-secret-123456",
          },
          storageRoot: root,
        },
        {
          command: "echo hello",
          executionPolicy: createDenyAllExecutionPolicy("remote_default"),
          files: [],
          jobId: "job_remote_auth",
          project: null,
          workspaceId: "workspace_1",
        },
        async () => {},
      );

      expect(result.adapterKind).toBe("managed_vendor");
      expect(observedAuthHeaders.length).toBeGreaterThan(0);
      expect(new Set(observedAuthHeaders)).toEqual(new Set(["Bearer fake-sandbox-token"]));
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("honors cancel checks for running commands", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root, maxWallTimeMs: 10_000 };

    const result = await executeSandboxCommand(
      config,
      {
        command: "sleep 5",
        executionPolicy: createDenyAllExecutionPolicy("user_command_default"),
        files: [],
        jobId: "job_cancel",
        project: null,
        workspaceId: "workspace_1",
      },
      async () => {},
      () => true,
    );

    expect(result.canceled).toBe(true);
    expect(result.exitCode).not.toBe(0);

    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      status: string;
    };
    expect(manifest.status).toBe("canceled");
  });

  it("fails closed when cancel checks throw during local execution polling", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root, maxWallTimeMs: 3_000 };

    const result = await executeSandboxCommand(
      config,
      {
        command: "sleep 0.5",
        executionPolicy: createDenyAllExecutionPolicy("user_command_default"),
        files: [],
        jobId: "job_cancel_checker_error",
        project: null,
        workspaceId: "workspace_1",
      },
      async () => {},
      async () => {
        throw new Error("store closed");
      },
    );

    expect(result.canceled).toBe(false);
    expect(result.exitCode).toBe(0);
  });

  it("writes artifact manifests for previews and deploys", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };
    const project = {
      createdAt: new Date().toISOString(),
      id: "project_1",
      name: "Preview",
      previewUrl: null,
      type: "website",
      workspaceId: "workspace_1",
    } as const;
    const files: ProjectFile[] = [
      {
        content: "<!doctype html><html><body>Preview</body></html>",
        id: "file_preview",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    const build = await buildStaticPreview(
      config,
      "workspace_1",
      "job_preview",
      project,
      files,
      async () => {},
    );

    expect(build.fileCount).toBe(1);
    expect(build.manifestPath).toContain("artifact-manifest.json");

    const manifest = JSON.parse(await readFile(build.manifestPath, "utf8")) as {
      artifactKind: string;
      sourceDigest: string;
      workspaceId: string;
    };
    expect(manifest.artifactKind).toBe("preview");
    expect(manifest.workspaceId).toBe("workspace_1");
    expect(manifest.sourceDigest).toBe(build.sourceDigest);

    const deploy = await createDeployArtifact(config, "workspace_1", "job_preview", build.buildDirectory, project);
    const deployManifest = JSON.parse(await readFile(deploy.manifestPath, "utf8")) as {
      artifactKind: string;
      relativePath: string;
      workspaceId: string;
    };
    expect(deployManifest.artifactKind).toBe("deploy");
    expect(deployManifest.relativePath).toContain("deploys");
    expect(deployManifest.workspaceId).toBe("workspace_1");

    await cleanupExecutionWorkspace(config, "job_preview");
  });

  it("fails closed when build and deploy helpers are called without project context", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };
    const files: ProjectFile[] = [
      {
        content: "<!doctype html><html><body>Preview</body></html>",
        id: "file_preview",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    await expect(
      buildStaticPreview(config, "workspace_1", "job_missing_project_preview", null as unknown as never, files, async () => {}),
    ).rejects.toMatchObject({
      code: "stale_state",
    });

    await expect(
      buildCloudServicePackage(
        config,
        "workspace_1",
        "job_missing_project_build",
        null as unknown as never,
        files,
        async () => {},
      ),
    ).rejects.toMatchObject({
      code: "stale_state",
    });

    const buildDirectory = join(root, "artifacts", "job_missing_project_deploy", "preview");
    await expect(
      createDeployArtifact(
        config,
        "workspace_1",
        "job_missing_project_deploy",
        buildDirectory,
        null as unknown as never,
      ),
    ).rejects.toMatchObject({
      code: "stale_state",
    });
  });

  it("writes package manifests for cloud-service build and deploy artifacts", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };
    const project = {
      createdAt: new Date().toISOString(),
      id: "project_service",
      name: "Worker runtime",
      previewUrl: null,
      type: "cloud-service",
      workspaceId: "workspace_1",
    } as const;
    const files: ProjectFile[] = [
      {
        content: "console.log('service');",
        id: "file_service",
        path: "src/server.js",
        projectId: "project_service",
        updatedAt: new Date().toISOString(),
      },
    ];

    const build = await buildCloudServicePackage(
      config,
      "workspace_1",
      "job_service_build",
      project,
      files,
      async () => {},
    );

    expect(build.artifactKind).toBe("build");
    expect(build.contentType).toBe("application/gzip");
    expect((await stat(build.entryFile)).size).toBeGreaterThan(0);

    const buildManifest = JSON.parse(await readFile(build.manifestPath, "utf8")) as {
      artifactKind: string;
      contentType: string;
      entryFile: string;
    };
    expect(buildManifest.artifactKind).toBe("build");
    expect(buildManifest.contentType).toBe("application/gzip");
    expect(buildManifest.entryFile).toBe("service-package.tar.gz");

    const deploy = await createDeployArtifact(
      config,
      "workspace_1",
      "job_service_build",
      build.buildDirectory,
      project,
    );
    const deployManifest = JSON.parse(await readFile(deploy.manifestPath, "utf8")) as {
      artifactKind: string;
      contentType: string;
      entryFile: string;
    };
    expect(deployManifest.artifactKind).toBe("deploy");
    expect(deployManifest.contentType).toBe("application/gzip");
    expect(deployManifest.entryFile).toBe("service-package.tar.gz");
  });
});
