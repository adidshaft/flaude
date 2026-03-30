import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSignedRequestHeaders } from "@flaude/security";
import { createSandboxService } from "./service.js";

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
  const root = await mkdtemp(join(tmpdir(), "flaude-sandbox-"));
  tempRoots.push(root);
  return root;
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
      const createTimestamp = new Date().toISOString();
      const createBody = JSON.stringify({
        input: {
          command: "echo sandbox",
          files: [],
          jobId: "job_sandbox",
          project: null,
          workspaceId: "workspace_1",
        },
      });
      const createHeaders = createSignedRequestHeaders({
        body: createBody,
        method: "POST",
        nonce: "sandbox-create-1",
        path: "/v1/executions",
        secret: "sandbox-shared-secret-123456",
        timestamp: createTimestamp,
      });

      const createResponse = await fetch(`${baseUrl}/v1/executions`, {
        body: createBody,
        headers: {
          "content-type": "application/json",
          ...createHeaders,
        },
        method: "POST",
      });
      expect(createResponse.status).toBe(200);

      let pollBody: any = null;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const path = "/v1/executions/job_sandbox?cursor=0";
        const pollHeaders = createSignedRequestHeaders({
          body: "",
          method: "GET",
          nonce: `sandbox-poll-${attempt}`,
          path,
          secret: "sandbox-shared-secret-123456",
          timestamp: new Date().toISOString(),
        });

        const pollResponse = await fetch(`${baseUrl}${path}`, {
          headers: pollHeaders,
        });
        pollBody = await pollResponse.json();
        if (pollBody.execution.status === "succeeded") {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }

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
    } finally {
      await service.close();
    }
  });
});
