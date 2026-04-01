import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSignedRequestHeaders } from "@flaude/security";
import { createSandboxService } from "./service.js";

const { mockSandboxCreate } = vi.hoisted(() => ({
  mockSandboxCreate: vi.fn(),
}));

vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    create: mockSandboxCreate,
  },
}));

const tempRoots: string[] = [];

afterEach(async () => {
  while (tempRoots.length) {
    const root = tempRoots.pop();
    if (root) {
      await rm(root, { recursive: true, force: true });
    }
  }
});

beforeEach(() => {
  mockSandboxCreate.mockReset();
});

async function makeTempRoot() {
  const root = await mkdtemp(join(tmpdir(), "flaude-sandbox-"));
  tempRoots.push(root);
  return root;
}

async function createExecution(baseUrl: string, body: string, nonce: string) {
  const headers = createSignedRequestHeaders({
    body,
    method: "POST",
    nonce,
    path: "/v1/executions",
    secret: "sandbox-shared-secret-123456",
    timestamp: new Date().toISOString(),
  });

  return fetch(`${baseUrl}/v1/executions`, {
    body,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    method: "POST",
  });
}

async function pollExecution(baseUrl: string, executionId: string, noncePrefix: string) {
  return pollUntilExecution(
    baseUrl,
    executionId,
    noncePrefix,
    (pollBody) => pollBody.execution.status !== "queued" && pollBody.execution.status !== "running",
  );
}

async function sendExecutionInput(
  baseUrl: string,
  executionId: string,
  body: string,
  nonce: string,
) {
  const path = `/v1/executions/${executionId}/input`;
  const headers = createSignedRequestHeaders({
    body,
    method: "POST",
    nonce,
    path,
    secret: "sandbox-shared-secret-123456",
    timestamp: new Date().toISOString(),
  });

  return fetch(`${baseUrl}${path}`, {
    body,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    method: "POST",
  });
}

async function pollUntilExecution(
  baseUrl: string,
  executionId: string,
  noncePrefix: string,
  predicate: (pollBody: any) => boolean,
) {
  let pollBody: any = null;
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const path = `/v1/executions/${executionId}?cursor=0`;
    const pollHeaders = createSignedRequestHeaders({
      body: "",
      method: "GET",
      nonce: `${noncePrefix}-${attempt}`,
      path,
      secret: "sandbox-shared-secret-123456",
      timestamp: new Date().toISOString(),
    });

    const pollResponse = await fetch(`${baseUrl}${path}`, {
      headers: pollHeaders,
    });
    pollBody = await pollResponse.json();
    if (predicate(pollBody)) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  return pollBody;
}

async function pollPersistedExecutionState(
  statePath: string,
  predicate: (state: any) => boolean,
) {
  let persistedState: any = null;
  for (let attempt = 0; attempt < 160; attempt += 1) {
    try {
      persistedState = JSON.parse(await readFile(statePath, "utf8"));
      if (predicate(persistedState)) {
        break;
      }
    } catch {
      persistedState = null;
    }

    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  return persistedState;
}

describe("@flaude/sandbox", () => {
  it("executes signed sandbox requests and returns durable poll state", async () => {
    const root = await makeTempRoot();
    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: "echo sandbox",
          files: [],
          jobId: "job_sandbox",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createResponse = await createExecution(baseUrl, createBody, "sandbox-create-1");
      expect(createResponse.status).toBe(200);
      const pollBody = await pollExecution(baseUrl, "job_sandbox", "sandbox-poll");

      expect(pollBody.execution.status).toBe("succeeded");
      expect(pollBody.result).toMatchObject({
        cleanupStatus: "completed",
        executorKind: "local_process",
        exitCode: 0,
      });
    } finally {
      await service.close();
    }
  });

  it("accepts line input on the remote-service local executor path", async () => {
    const root = await makeTempRoot();
    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: 'sed -n "1{p;q;}"',
          files: [],
          jobId: "job_input",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createResponse = await createExecution(baseUrl, createBody, "sandbox-input-create");
      expect(createResponse.status).toBe(200);

      const runningPoll = await pollUntilExecution(
        baseUrl,
        "job_input",
        "sandbox-input-running",
        (pollBody) => pollBody.execution.status === "running",
      );
      expect(runningPoll.execution.status).toBe("running");

      const inputResponse = await sendExecutionInput(
        baseUrl,
        "job_input",
        JSON.stringify({
          appendNewline: true,
          input: "hello",
          inputId: "stdin_1",
        }),
        "sandbox-input-send",
      );
      expect(inputResponse.status).toBe(200);

      const finishedPoll = await pollExecution(baseUrl, "job_input", "sandbox-input-finished");
      expect(finishedPoll.execution.status).toBe("succeeded");
      expect(finishedPoll.logs.some((line: string) => line.includes("hello"))).toBe(true);
    } finally {
      await service.close();
    }
  });

  it("queues early line input before local executor stdin is ready", async () => {
    const root = await makeTempRoot();
    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: 'sed -n "1{p;q;}"',
          files: [],
          jobId: "job_input_queued",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createResponse = await createExecution(baseUrl, createBody, "sandbox-queued-create");
      expect(createResponse.status).toBe(200);

      const inputResponse = await sendExecutionInput(
        baseUrl,
        "job_input_queued",
        JSON.stringify({
          appendNewline: true,
          input: "early",
          inputId: "stdin_queued_1",
        }),
        "sandbox-queued-send",
      );
      expect(inputResponse.status).toBe(200);

      const finishedPoll = await pollExecution(
        baseUrl,
        "job_input_queued",
        "sandbox-queued-finished",
      );
      expect(finishedPoll.execution.status).toBe("succeeded");
      expect(finishedPoll.logs.some((line: string) => line.includes("early"))).toBe(true);
    } finally {
      await service.close();
    }
  });

  it("blocks interpreters on the local executor even when the service is called directly", async () => {
    const root = await makeTempRoot();
    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: 'node -e "console.log(1)"',
          files: [],
          jobId: "job_blocked_interpreter",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createResponse = await createExecution(baseUrl, createBody, "sandbox-blocked-interpreter");

      expect(createResponse.status).toBe(403);
      expect(await createResponse.json()).toMatchObject({
        error: {
          code: "policy_blocked",
        },
      });
    } finally {
      await service.close();
    }
  });

  it("rejects allowlist egress on the service local executor path", async () => {
    const root = await makeTempRoot();
    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: "echo sandbox",
          executionPolicy: {
            egress: {
              allowedHosts: ["registry.npmjs.org"],
              mode: "allowlist",
              reason: "package_install",
            },
          },
          files: [],
          jobId: "job_local_allowlist_rejected",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createResponse = await createExecution(baseUrl, createBody, "sandbox-local-allowlist");

      expect(createResponse.status).toBe(403);
      expect(await createResponse.json()).toMatchObject({
        error: {
          code: "network_unavailable",
        },
      });
    } finally {
      await service.close();
    }
  });

  it("blocks replayed signed requests", async () => {
    const root = await makeTempRoot();
    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const timestamp = new Date().toISOString();
      const body = JSON.stringify({
        input: {
          command: "echo sandbox",
          files: [],
          jobId: "job_replay",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const headers = createSignedRequestHeaders({
        body,
        method: "POST",
        nonce: "sandbox-replay-1",
        path: "/v1/executions",
        secret: "sandbox-shared-secret-123456",
        timestamp,
      });

      const first = await fetch(`${baseUrl}/v1/executions`, {
        body,
        headers: {
          "content-type": "application/json",
          ...headers,
        },
        method: "POST",
      });
      const second = await fetch(`${baseUrl}/v1/executions`, {
        body,
        headers: {
          "content-type": "application/json",
          ...headers,
        },
        method: "POST",
      });

      expect(first.status).toBe(200);
      expect(second.status).toBe(409);
      expect(await second.json()).toMatchObject({
        error: {
          code: "replay_blocked",
        },
      });
      const replayPoll = await pollExecution(baseUrl, "job_replay", "sandbox-replay-poll");
      expect(replayPoll.execution.status).toBe("succeeded");
    } finally {
      await service.close();
    }
  });

  it("reloads terminal execution state after a sandbox-service restart", async () => {
    const root = await makeTempRoot();
    const firstService = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      finishedExecutionTtlMs: 60_000,
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await firstService.listen();
    const firstAddress = firstService.server.address();
    const firstPort = typeof firstAddress === "object" && firstAddress ? firstAddress.port : 0;
    const firstBaseUrl = `http://127.0.0.1:${firstPort}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: "echo durable sandbox",
          files: [],
          jobId: "job_restartable",
          project: null,
          workspaceId: "workspace_1",
        },
      });

      const createResponse = await createExecution(firstBaseUrl, createBody, "sandbox-restartable-create");
      expect(createResponse.status).toBe(200);

      const initialPoll = await pollExecution(firstBaseUrl, "job_restartable", "sandbox-restartable-poll");
      expect(initialPoll.execution.status).toBe("succeeded");
      expect(initialPoll.result?.exitCode).toBe(0);
    } finally {
      await firstService.close();
    }

    const restartedService = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      finishedExecutionTtlMs: 60_000,
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await restartedService.listen();
    const restartedAddress = restartedService.server.address();
    const restartedPort = typeof restartedAddress === "object" && restartedAddress ? restartedAddress.port : 0;
    const restartedBaseUrl = `http://127.0.0.1:${restartedPort}`;

    try {
      const reloadedPoll = await pollExecution(
        restartedBaseUrl,
        "job_restartable",
        "sandbox-restartable-reloaded-poll",
      );

      expect(reloadedPoll.execution.status).toBe("succeeded");
      expect(reloadedPoll.result).toMatchObject({
        cleanupStatus: "completed",
        exitCode: 0,
      });
    } finally {
      await restartedService.close();
    }
  });

  it("marks persisted in-flight executions as interrupted after restart", async () => {
    const root = await makeTempRoot();
    const persistedStatePath = join(root, "sandbox-service", "executions", "job_interrupted.json");
    await mkdir(join(root, "sandbox-service", "executions"), { recursive: true });
    await writeFile(
      persistedStatePath,
      `${JSON.stringify(
        {
          createdAt: "2026-03-31T00:00:00.000Z",
          error: null,
          id: "job_interrupted",
          logs: ["Booting sandbox..."],
          result: null,
          status: "running",
          updatedAt: "2026-03-31T00:00:02.000Z",
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    const service = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      finishedExecutionTtlMs: 60_000,
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const interruptedPoll = await pollExecution(baseUrl, "job_interrupted", "sandbox-interrupted-poll");
      expect(interruptedPoll.execution.status).toBe("failed");
      expect(interruptedPoll.error).toMatchObject({
        code: "sandbox_interrupted",
      });
      expect(interruptedPoll.logs.some((line: string) => line.includes("Booting sandbox..."))).toBe(true);
      expect(interruptedPoll.result).toBeNull();
    } finally {
      await service.close();
    }
  });

  it("recovers a real active execution as interrupted after restart", async () => {
    const root = await makeTempRoot();
    const persistedStatePath = join(root, "sandbox-service", "executions", "job_live_interrupted.json");
    const firstService = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      finishedExecutionTtlMs: 60_000,
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await firstService.listen();
    const firstAddress = firstService.server.address();
    const firstPort = typeof firstAddress === "object" && firstAddress ? firstAddress.port : 0;
    const firstBaseUrl = `http://127.0.0.1:${firstPort}`;

    const createBody = JSON.stringify({
      input: {
        command: "sleep 10",
        files: [],
        jobId: "job_live_interrupted",
        project: null,
        workspaceId: "workspace_1",
      },
    });

    try {
      const createResponse = await createExecution(
        firstBaseUrl,
        createBody,
        "sandbox-live-interrupted-create",
      );
      expect(createResponse.status).toBe(200);

      const runningPoll = await pollUntilExecution(
        firstBaseUrl,
        "job_live_interrupted",
        "sandbox-live-interrupted-running",
        (pollBody) => pollBody.execution.status === "running",
      );
      expect(runningPoll.execution.status).toBe("running");

      const persistedState = await pollPersistedExecutionState(
        persistedStatePath,
        (state) =>
          state?.status === "running" &&
          Array.isArray(state.logs) &&
          state.logs.some((line: string) => line.includes("Booting sandbox...")),
      );
      expect(persistedState).toMatchObject({
        id: "job_live_interrupted",
        status: "running",
      });
    } finally {
      await firstService.close();
    }

    const restartedService = await createSandboxService({
      allowlistEgressSupported: false,
      executionConfig: {
        adapterKind: "local_process",
        storageRoot: root,
      },
      executorKind: "local_process",
      finishedExecutionTtlMs: 60_000,
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
    });

    await restartedService.listen();
    const restartedAddress = restartedService.server.address();
    const restartedPort = typeof restartedAddress === "object" && restartedAddress ? restartedAddress.port : 0;
    const restartedBaseUrl = `http://127.0.0.1:${restartedPort}`;

    try {
      const interruptedPoll = await pollExecution(
        restartedBaseUrl,
        "job_live_interrupted",
        "sandbox-live-interrupted-reloaded",
      );

      expect(interruptedPoll.execution.status).toBe("failed");
      expect(interruptedPoll.error).toMatchObject({
        code: "sandbox_interrupted",
      });
      expect(interruptedPoll.result).toBeNull();
    } finally {
      await restartedService.close();
    }
  });

  it("uses the managed executor path only when Vercel Sandbox is configured", async () => {
    const root = await makeTempRoot();
    const writeFiles = vi.fn().mockResolvedValue(undefined);
    const stop = vi.fn().mockResolvedValue(undefined);
    const waitControl: {
      resolve?: (value: { exitCode: number }) => void;
    } = {};
    const waitPromise = new Promise<{ exitCode: number }>((resolve) => {
      waitControl.resolve = resolve;
    });
    const wait = vi.fn().mockImplementation(() => waitPromise);
    const kill = vi.fn().mockResolvedValue(undefined);
    const logs = async function* () {
      yield { data: "sandbox ok\n", stream: "stdout" as const };
    };
    const runCommand = vi.fn().mockResolvedValue({
      kill,
      logs,
      wait,
    });
    mockSandboxCreate.mockResolvedValue({
      runCommand,
      stop,
      writeFiles,
    });

    const service = await createSandboxService({
      allowlistEgressSupported: true,
      executionConfig: {
        adapterKind: "managed_vendor",
        storageRoot: root,
      },
      executorKind: "managed_vendor",
      host: "127.0.0.1",
      port: 0,
      sharedSecret: "sandbox-shared-secret-123456",
      vercelSandbox: {
        projectId: "prj_test",
        runtime: "node24",
        teamId: "team_test",
        token: "token_test",
      },
    });

    await service.listen();
    const address = service.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const createBody = JSON.stringify({
        input: {
          command: "node src/server.js",
          executionPolicy: {
            egress: {
              allowedHosts: [],
              mode: "deny_all",
              reason: "managed_vendor_default",
            },
          },
          files: [
            {
              content: "console.log('service');",
              id: "file_service",
              path: "src/server.js",
              projectId: "project_1",
              updatedAt: new Date().toISOString(),
            },
          ],
          jobId: "job_managed_service",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createResponse = await createExecution(baseUrl, createBody, "sandbox-managed-create");
      expect(createResponse.status).toBe(200);

      const runningPoll = await pollUntilExecution(
        baseUrl,
        "job_managed_service",
        "sandbox-managed-running",
        (pollBody) => pollBody.execution.status === "running",
      );
      expect(runningPoll.execution.status).toBe("running");

      const inputResponse = await sendExecutionInput(
        baseUrl,
        "job_managed_service",
        JSON.stringify({
          appendNewline: true,
          input: "hello",
          inputId: "stdin_managed_1",
        }),
        "sandbox-managed-input",
      );
      expect(inputResponse.status).toBe(409);
      expect(await inputResponse.json()).toMatchObject({
        error: {
          code: "stdin_unsupported",
        },
      });

      if (waitControl.resolve) {
        waitControl.resolve({ exitCode: 0 });
      }
      const finishedPoll = await pollExecution(baseUrl, "job_managed_service", "sandbox-managed-poll");
      expect(finishedPoll.execution.status).toBe("succeeded");
      expect(finishedPoll.result).toMatchObject({
        executorKind: "managed_vendor",
      });
      expect(writeFiles).toHaveBeenCalledTimes(1);
      expect(runCommand).toHaveBeenCalledTimes(1);
      expect(stop).toHaveBeenCalled();
    } finally {
      await service.close();
    }
  });
});
