import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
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

type PersistedExecutionState = Omit<ExecutionState, "cancelRequested">;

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

function getExecutionStateRoot(storageRoot: string) {
  return join(storageRoot, "sandbox-service", "executions");
}

function getExecutionStatePath(storageRoot: string, executionId: string) {
  return join(getExecutionStateRoot(storageRoot), `${executionId}.json`);
}

function toPersistedExecutionState(state: ExecutionState): PersistedExecutionState {
  return {
    createdAt: state.createdAt,
    error: state.error,
    id: state.id,
    logs: state.logs,
    result: state.result,
    status: state.status,
    updatedAt: state.updatedAt,
  };
}

async function loadPersistedExecutionStates(
  storageRoot: string,
  finishedExecutionTtlMs: number,
) {
  const executions = new Map<string, ExecutionState>();
  const stateRoot = getExecutionStateRoot(storageRoot);
  await mkdir(stateRoot, { recursive: true });

  const entries = await readdir(stateRoot, { withFileTypes: true }).catch(() => []);
  const now = Date.now();

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }

    const path = join(stateRoot, entry.name);

    try {
      const raw = await readFile(path, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedExecutionState>;
      if (!parsed.id || !parsed.createdAt || !parsed.updatedAt || !parsed.status) {
        await rm(path, { force: true });
        continue;
      }

      const updatedAtMs = Date.parse(parsed.updatedAt);
      const terminal = parsed.status !== "queued" && parsed.status !== "running";
      if (terminal && Number.isFinite(updatedAtMs) && now - updatedAtMs > finishedExecutionTtlMs) {
        await rm(path, { force: true });
        continue;
      }

      const restartedWhileActive = parsed.status === "queued" || parsed.status === "running";
      executions.set(parsed.id, {
        cancelRequested: false,
        createdAt: parsed.createdAt,
        error: restartedWhileActive
          ? {
              code: "sandbox_interrupted",
              message: "Sandbox service restarted before the execution reached a terminal state.",
            }
          : parsed.error ?? null,
        id: parsed.id,
        logs: Array.isArray(parsed.logs) ? parsed.logs.filter((line) => typeof line === "string") : [],
        result: restartedWhileActive ? null : (parsed.result as SandboxRunResult | null) ?? null,
        status: restartedWhileActive ? "failed" : parsed.status,
        updatedAt: restartedWhileActive ? new Date().toISOString() : parsed.updatedAt,
      });
    } catch {
      await rm(path, { force: true }).catch(() => undefined);
    }
  }

  return executions;
}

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

  const finishedExecutionTtlMs = config.finishedExecutionTtlMs ?? 10 * 60 * 1000;
  const executions = await loadPersistedExecutionStates(config.executionConfig.storageRoot, finishedExecutionTtlMs);
  const seenNonces = new Map<string, number>();
  const nonceTtlMs = config.nonceTtlMs ?? 5 * 60 * 1000;
  const maxBodyBytes = config.maxBodyBytes ?? 4 * 1024 * 1024;
  const persistenceQueue = new Map<string, Promise<void>>();
  let closing = false;

  const persistExecution = (state: ExecutionState) => {
    if (closing) {
      return Promise.resolve();
    }
    const current = persistenceQueue.get(state.id) ?? Promise.resolve();
    const next = current
      .catch(() => undefined)
      .then(async () => {
        if (closing) {
          return;
        }
        const path = getExecutionStatePath(config.executionConfig.storageRoot, state.id);
        const tempPath = `${path}.tmp`;
        await mkdir(getExecutionStateRoot(config.executionConfig.storageRoot), { recursive: true });
        await writeFile(tempPath, `${JSON.stringify(toPersistedExecutionState(state), null, 2)}\n`, "utf8");
        await rename(tempPath, path);
      })
      .catch(() => undefined)
      .finally(() => {
        if (persistenceQueue.get(state.id) === next) {
          persistenceQueue.delete(state.id);
        }
      });

    persistenceQueue.set(state.id, next);
    return next;
  };

  const deletePersistedExecution = (executionId: string) => {
    if (closing) {
      return Promise.resolve();
    }
    const current = persistenceQueue.get(executionId) ?? Promise.resolve();
    const next = current
      .catch(() => undefined)
      .then(() => rm(getExecutionStatePath(config.executionConfig.storageRoot, executionId), { force: true }))
      .catch(() => undefined)
      .finally(() => {
        if (persistenceQueue.get(executionId) === next) {
          persistenceQueue.delete(executionId);
        }
      });

    persistenceQueue.set(executionId, next);
    return next;
  };

  const scheduleExecutionCleanup = (executionId: string, delayMs = finishedExecutionTtlMs) => {
    setTimeout(() => {
      const state = executions.get(executionId);
      if (!state) {
        return;
      }
      if (state.status === "running" || state.status === "queued") {
        return;
      }
      executions.delete(executionId);
      void deletePersistedExecution(executionId);
    }, Math.max(0, delayMs)).unref();
  };

  for (const state of executions.values()) {
    if (state.status !== "running" && state.status !== "queued") {
      await persistExecution(state);
      const ageMs = Math.max(0, Date.now() - Date.parse(state.updatedAt));
      scheduleExecutionCleanup(state.id, finishedExecutionTtlMs - ageMs);
    }
  }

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
      await persistExecution(state);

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
            void persistExecution(state);
          },
          () => state.cancelRequested,
        );

        state.result = result;
        state.status = result.canceled ? "canceled" : result.timedOut ? "timed_out" : result.exitCode === 0 ? "succeeded" : "failed";
        state.updatedAt = new Date().toISOString();
        await persistExecution(state);
      } catch (error) {
        state.error = {
          code: getErrorCode(error),
          message: error instanceof Error ? error.message : "Sandbox execution failed.",
        };
        state.status = state.error.code === "job_canceled" ? "canceled" : "failed";
        state.updatedAt = new Date().toISOString();
        await persistExecution(state);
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
        await persistExecution(state);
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
          await persistExecution(state);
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
    close: async () => {
      closing = true;
      await Promise.allSettled(persistenceQueue.values());
      await new Promise<void>((resolvePromise, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolvePromise();
        });
      });
    },
    listen: async () =>
      new Promise<void>((resolvePromise, reject) => {
        server.once("error", reject);
        server.listen(config.port, config.host, () => resolvePromise());
      }),
    server,
  };
}
