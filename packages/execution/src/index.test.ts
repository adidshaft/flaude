import { createServer } from "node:http";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectFile } from "@flaude/contracts";
import {
  buildStaticPreview,
  cleanupExecutionWorkspace,
  createAllowlistExecutionPolicy,
  createDenyAllExecutionPolicy,
  createDeployArtifact,
  executeSandboxCommand,
  materializeProjectWorkspace,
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
      executionPolicy: createAllowlistExecutionPolicy(["registry.npmjs.org"], "package_install"),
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
        storageRoot: root,
      },
      {
        command: "echo hello",
        executionPolicy: createAllowlistExecutionPolicy(["registry.npmjs.org"], "package_install"),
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

  it("dispatches managed vendor executions through the remote sandbox service", async () => {
    const root = await makeTempRoot();
    const requests: Array<{ method?: string; url?: string }> = [];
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
      );

      expect(result.adapterKind).toBe("managed_vendor");
      expect(result.executorKind).toBe("local_process");
      expect(logs).toContain("remote log line");
      expect(requests.map((request) => `${request.method}:${request.url}`)).toEqual([
        "POST:/v1/executions",
        "GET:/v1/executions/job_remote?cursor=0",
        "GET:/v1/executions/job_remote?cursor=1",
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
        command: 'node -e "setTimeout(() => {}, 5000)"',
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
});
