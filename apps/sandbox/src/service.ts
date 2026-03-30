import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdir } from "node:fs/promises";
import {
  createDenyAllExecutionPolicy,
  executeSandboxCommand,
  type ExecutionConfig,
  type SandboxAdapterKind,
  type SandboxRunInput,
  type SandboxRunResult,
} from "@flaude/execution";
import { verifySignedRequest } from "@flaude/security";

type ExecutionState = {
  cancelRequested: boolean;
  createdAt: string;
  error: {
    code: string;
    message: string;
  } | null;
  id: string;
  logs: string[];
  result: SandboxRunResult | null;
  status: "queued" | "running" | "succeeded" | "failed" | "timed_out" | "canceled";
  updatedAt: string;
};

export type SandboxServiceConfig = {
  allowlistEgressSupported: boolean;
  executionConfig: ExecutionConfig;
  executorKind: SandboxAdapterKind;
  finishedExecutionTtlMs?: number;
  host: string;
  maxBodyBytes?: number;
  nonceTtlMs?: number;
  port: number;
  sharedSecret: string;
  signatureMaxAgeMs?: number;
};

export type SandboxService = {
  close: () => Promise<void>;
  listen: () => Promise<void>;
  server: Server;
};

function getErrorCode(error: unknown) {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "sandbox_failed";
}

function json(response: ServerResponse, statusCode: number, payload: unknown) {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(`${JSON.stringify(payload)}\n`);
}

async function readRawBody(request: IncomingMessage, maxBytes: number) {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > maxBytes) {
      throw Object.assign(new Error("Request body exceeds the sandbox service limit."), {
        code: "payload_too_large",
      });
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString("utf8");
}

function parseExecutionCreateBody(rawBody: string): SandboxRunInput {
  const parsed = JSON.parse(rawBody) as { input?: SandboxRunInput };
  if (!parsed?.input || typeof parsed.input !== "object") {
    throw Object.assign(new Error("Sandbox execution request is missing an input payload."), {
      code: "bad_request",
    });
  }

  return {
    ...parsed.input,
    executionPolicy: parsed.input.executionPolicy ?? createDenyAllExecutionPolicy("managed_vendor_default"),
  };
}

function snapshotExecution(
  state: ExecutionState,
  cursor: number,
  execution: {
    allowlistEgressSupported: boolean;
    executorKind: SandboxAdapterKind;
  },
) {
  return {
    execution: {
      allowlistEgressSupported: execution.allowlistEgressSupported,
      executorKind: execution.executorKind,
      id: state.id,
      status: state.status,
      updatedAt: state.updatedAt,
    },
    error: state.error,
    logs: state.logs.slice(cursor),
    nextCursor: state.logs.length,
    result: state.result,
  };
}

export async function createSandboxService(config: SandboxServiceConfig): Promise<SandboxService> {
  await mkdir(config.executionConfig.storageRoot, { recursive: true });

  const executions = new Map<string, ExecutionState>();
  const seenNonces = new Map<string, number>();
  const nonceTtlMs = config.nonceTtlMs ?? 5 * 60 * 1000;
  const finishedExecutionTtlMs = config.finishedExecutionTtlMs ?? 10 * 60 * 1000;
  const maxBodyBytes = config.maxBodyBytes ?? 4 * 1024 * 1024;

  const scheduleExecutionCleanup = (executionId: string) => {
    setTimeout(() => {
      const state = executions.get(executionId);
      if (!state) {
        return;
      }
      if (state.status === "running" || state.status === "queued") {
        return;
      }
      executions.delete(executionId);
    }, finishedExecutionTtlMs).unref();
  };

  const cleanupNonces = () => {
    const now = Date.now();
    for (const [nonce, expiresAt] of seenNonces.entries()) {
      if (expiresAt <= now) {
        seenNonces.delete(nonce);
      }
    }
  };

  const runExecution = (input: SandboxRunInput, state: ExecutionState) => {
    void (async () => {
      state.status = "running";
      state.updatedAt = new Date().toISOString();

      try {
        const result = await executeSandboxCommand(
          {
            ...config.executionConfig,
            adapterKind: config.executorKind,
          },
          input,
          async (line) => {
            state.logs.push(line);
            state.updatedAt = new Date().toISOString();
          },
          () => state.cancelRequested,
        );

        state.result = result;
        state.status = result.canceled ? "canceled" : result.timedOut ? "timed_out" : result.exitCode === 0 ? "succeeded" : "failed";
        state.updatedAt = new Date().toISOString();
      } catch (error) {
        state.error = {
          code: getErrorCode(error),
          message: error instanceof Error ? error.message : "Sandbox execution failed.",
        };
        state.status = state.error.code === "job_canceled" ? "canceled" : "failed";
        state.updatedAt = new Date().toISOString();
      } finally {
        scheduleExecutionCleanup(state.id);
      }
    })();
  };

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      const pathWithQuery = `${url.pathname}${url.search}`;

      if ((url.pathname === "/healthz" || url.pathname === "/") && request.method === "GET") {
        json(response, 200, {
          execution: {
            adapterKind: "managed_vendor",
            allowlistEgressSupported: config.allowlistEgressSupported,
            executorKind: config.executorKind,
            remoteServiceConfigured: true,
          },
          ok: true,
          service: "sandbox",
        });
        return;
      }

      if (!request.method) {
        json(response, 405, {
          error: {
            code: "method_not_allowed",
            message: "HTTP method is required.",
          },
        });
        return;
      }

      const rawBody = request.method === "GET" ? "" : await readRawBody(request, maxBodyBytes);
      cleanupNonces();

      const timestamp = String(request.headers["x-flaude-timestamp"] ?? "");
      const nonce = String(request.headers["x-flaude-nonce"] ?? "");
      const signature = String(request.headers["x-flaude-signature"] ?? "");
      if (!timestamp || !nonce || !signature) {
        json(response, 401, {
          error: {
            code: "auth_missing",
            message: "Signed sandbox headers are required.",
          },
        });
        return;
      }

      if (seenNonces.has(nonce)) {
        json(response, 409, {
          error: {
            code: "replay_blocked",
            message: "Sandbox request nonce has already been used.",
          },
        });
        return;
      }

      const verification = verifySignedRequest({
        body: rawBody,
        maxAgeMs: config.signatureMaxAgeMs ?? 5 * 60 * 1000,
        method: request.method,
        nonce,
        path: pathWithQuery,
        secret: config.sharedSecret,
        signature,
        timestamp,
      });
      if (!verification.ok) {
        json(response, 401, {
          error: {
            code: verification.reason === "timestamp_expired" ? "auth_expired" : "auth_invalid",
            message:
              verification.reason === "timestamp_expired"
                ? "Sandbox request signature expired."
                : "Sandbox request signature is invalid.",
          },
        });
        return;
      }
      seenNonces.set(nonce, Date.now() + nonceTtlMs);

      if (request.method === "POST" && url.pathname === "/v1/executions") {
        const input = parseExecutionCreateBody(rawBody);
        const existing = executions.get(input.jobId);
        if (existing) {
          json(
            response,
            200,
            snapshotExecution(existing, 0, {
              allowlistEgressSupported: config.allowlistEgressSupported,
              executorKind: config.executorKind,
            }),
          );
          return;
        }

        const state: ExecutionState = {
          cancelRequested: false,
          createdAt: new Date().toISOString(),
          error: null,
          id: input.jobId,
          logs: [],
          result: null,
          status: "queued",
          updatedAt: new Date().toISOString(),
        };
        executions.set(state.id, state);
        runExecution(input, state);

        json(
          response,
          200,
          snapshotExecution(state, 0, {
            allowlistEgressSupported: config.allowlistEgressSupported,
            executorKind: config.executorKind,
          }),
        );
        return;
      }

      const executionMatch = url.pathname.match(/^\/v1\/executions\/([^/]+)(?:\/cancel)?$/);
      if (executionMatch) {
        const executionId = decodeURIComponent(executionMatch[1] ?? "");
        const state = executions.get(executionId);
        if (!state) {
          json(response, 404, {
            error: {
              code: "execution_not_found",
              message: "Sandbox execution does not exist.",
            },
          });
          return;
        }

        if (request.method === "POST" && url.pathname.endsWith("/cancel")) {
          state.cancelRequested = true;
          state.updatedAt = new Date().toISOString();
          json(
            response,
            200,
            snapshotExecution(state, 0, {
              allowlistEgressSupported: config.allowlistEgressSupported,
              executorKind: config.executorKind,
            }),
          );
          return;
        }

        if (request.method === "GET") {
          const cursor = Number.parseInt(url.searchParams.get("cursor") ?? "0", 10);
          json(
            response,
            200,
            snapshotExecution(state, Number.isFinite(cursor) ? cursor : 0, {
              allowlistEgressSupported: config.allowlistEgressSupported,
              executorKind: config.executorKind,
            }),
          );
          return;
        }
      }

      json(response, 404, {
        error: {
          code: "not_found",
          message: "Sandbox route not found.",
        },
      });
    } catch (error) {
      const code = getErrorCode(error);
      const statusCode = code === "bad_request" ? 400 : code === "payload_too_large" ? 413 : 500;
      json(response, statusCode, {
        error: {
          code,
          message: error instanceof Error ? error.message : "Sandbox service failure.",
        },
      });
    }
  });

  return {
    close: async () =>
      new Promise<void>((resolvePromise, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolvePromise();
        });
      }),
    listen: async () =>
      new Promise<void>((resolvePromise, reject) => {
        server.once("error", reject);
        server.listen(config.port, config.host, () => resolvePromise());
      }),
    server,
  };
}
