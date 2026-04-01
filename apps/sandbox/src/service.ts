import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Sandbox, type NetworkPolicy } from "@vercel/sandbox";
import {
  cleanupExecutionWorkspace,
  createDenyAllExecutionPolicy,
  materializeProjectWorkspace,
  normalizeExecutionPolicy,
  type ExecutionConfig,
  type ExecutionRunManifest,
  type SandboxAdapterKind,
  type SandboxExecutionPolicy,
  type SandboxRunInput,
  type SandboxRunResult,
} from "@flaude/execution";
import { classifyCommand, redactSensitiveText, requiresAllowlistEgress, verifySignedRequest } from "@flaude/security";

type ExecutionState = {
  acceptedInputIds: string[];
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

type ActiveExecutionControl = {
  cancel: () => Promise<void>;
  stdinSupported: boolean;
  writeInput?: (input: { appendNewline: boolean; input: string; inputId: string }) => Promise<boolean>;
};

type ExecutionInputPayload = {
  appendNewline: boolean;
  input: string;
  inputId: string;
};

type VercelSandboxConfig = {
  projectId: string;
  runtime?: string;
  teamId: string;
  timeoutMs?: number;
  token: string;
  vcpus?: number;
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
  vercelSandbox?: VercelSandboxConfig;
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
    acceptedInputIds: state.acceptedInputIds,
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
        acceptedInputIds: Array.isArray(parsed.acceptedInputIds)
          ? parsed.acceptedInputIds.filter((value) => typeof value === "string")
          : [],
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

function createExecutionError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

function tokenizeCommand(command: string) {
  return command.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((part) => part.replaceAll('"', "")) ?? [];
}

function hashContent(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function fingerprintFiles(files: SandboxRunInput["files"]) {
  return hashContent(
    files
      .map((file) => `${file.path}\u0000${file.content.length}\u0000${file.content}`)
      .sort()
      .join("\n"),
  );
}

async function persistRunManifest(path: string, manifest: ExecutionRunManifest) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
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

function validateExecutionInput(
  input: SandboxRunInput,
  config: Pick<SandboxServiceConfig, "allowlistEgressSupported" | "executorKind">,
) {
  const executionPolicy = normalizeExecutionPolicy(input.executionPolicy, {
    adapterKind: "managed_vendor",
    allowlistEgressSupported: config.allowlistEgressSupported,
    executorKind: config.executorKind,
  });
  const classification = classifyCommand(input.command, {
    adapterKind: "managed_vendor",
    allowlistEgressSupported: config.allowlistEgressSupported,
    executorKind: config.executorKind,
  });

  if (!classification.allowed) {
    throw createExecutionError(
      "policy_blocked",
      classification.reason ?? "Command blocked by sandbox policy.",
    );
  }

  if (requiresAllowlistEgress(classification) && executionPolicy.egress.mode !== "allowlist") {
    throw createExecutionError(
      "network_unavailable",
      "Package-manager workflows require explicit allowlist egress on an isolated executor.",
    );
  }

  return {
    ...input,
    executionPolicy,
  };
}

function parseExecutionInputBody(rawBody: string) {
  const parsed = JSON.parse(rawBody) as {
    appendNewline?: boolean;
    input?: unknown;
    inputId?: unknown;
  };

  if (typeof parsed.input !== "string" || parsed.input.length === 0) {
    throw Object.assign(new Error("Sandbox input request requires a non-empty input string."), {
      code: "bad_request",
    });
  }

  if (typeof parsed.inputId !== "string" || parsed.inputId.trim().length === 0) {
    throw Object.assign(new Error("Sandbox input request requires a stable inputId."), {
      code: "bad_request",
    });
  }

  return {
    appendNewline: parsed.appendNewline !== false,
    input: parsed.input,
    inputId: parsed.inputId.trim(),
  } satisfies ExecutionInputPayload;
}

function buildSnapshotExecutionPayload(
  state: ExecutionState,
  execution: {
    allowlistEgressSupported: boolean;
    executorKind: SandboxAdapterKind;
  },
) {
  return {
    allowlistEgressSupported: execution.allowlistEgressSupported,
    executorKind: execution.executorKind,
    id: state.id,
    postSpawnInputSupported: execution.executorKind === "local_process",
    ptySupported: false,
    status: state.status,
    updatedAt: state.updatedAt,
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
    execution: buildSnapshotExecutionPayload(state, execution),
    error: state.error,
    logs: state.logs.slice(cursor),
    nextCursor: state.logs.length,
    result: state.result,
  };
}

function toNetworkPolicy(policy: SandboxExecutionPolicy): NetworkPolicy {
  if (policy.egress.mode === "deny_all") {
    return "deny-all";
  }

  return {
    allow: policy.egress.allowedHosts,
  };
}

export async function createSandboxService(config: SandboxServiceConfig): Promise<SandboxService> {
  await mkdir(config.executionConfig.storageRoot, { recursive: true });

  if (config.executorKind === "managed_vendor" && !config.vercelSandbox) {
    throw createExecutionError(
      "adapter_unavailable",
      "Managed isolated execution requires explicit Vercel Sandbox credentials.",
    );
  }

  const finishedExecutionTtlMs = config.finishedExecutionTtlMs ?? 10 * 60 * 1000;
  const executions = await loadPersistedExecutionStates(config.executionConfig.storageRoot, finishedExecutionTtlMs);
  const activeExecutions = new Map<string, ActiveExecutionControl>();
  const pendingInputs = new Map<string, ExecutionInputPayload[]>();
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
      activeExecutions.delete(executionId);
      pendingInputs.delete(executionId);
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

  const createBaseManifest = (
    input: SandboxRunInput,
    state: ExecutionState,
    workingDirectory: string,
  ): ExecutionRunManifest => ({
    adapterKind: "managed_vendor",
    cleanupError: null,
    cleanupStatus: "pending",
    command: redactSensitiveText(input.command),
    createdAt: state.createdAt,
    durationMs: 0,
    executable: tokenizeCommand(input.command)[0] ?? "",
    executorKind: config.executorKind,
    exitCode: null,
    fileCount: input.files.length,
    finishedAt: null,
    jobId: input.jobId,
    logBytes: 0,
    projectId: input.project?.id ?? null,
    requiresApproval: false,
    riskFlags: [],
    sourceDigest: fingerprintFiles(input.files),
    status: "running",
    timedOut: false,
    truncated: false,
    workspaceDir: workingDirectory,
    workspaceId: input.workspaceId,
    executionPolicy: input.executionPolicy ?? createDenyAllExecutionPolicy("managed_vendor_default"),
  });

  const runLocalExecution = async (input: SandboxRunInput, state: ExecutionState) => {
    const workingDirectory = await materializeProjectWorkspace(config.executionConfig, input.jobId, input.files);
    const runDirectory = join(config.executionConfig.storageRoot, "runs", input.jobId);
    const manifestPath = join(runDirectory, "manifest.json");
    const baseManifest = createBaseManifest(input, state, workingDirectory);
    const [command, ...args] = tokenizeCommand(input.command);
    if (!command) {
      throw createExecutionError("policy_blocked", "Command missing executable.");
    }
    const allowedHostsCsv = input.executionPolicy?.egress.allowedHosts.join(",") ?? "";
    const egressMode = input.executionPolicy?.egress.mode ?? "deny_all";

    await persistRunManifest(manifestPath, baseManifest);

    let totalBytes = 0;
    let canceled = false;
    let truncated = false;
    let timedOut = false;
    let cleanupError: string | null = null;
    const startedAt = Date.now();
    const child = spawn(command, args, {
      cwd: workingDirectory,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: workingDirectory,
        NODE_ENV: "production",
        FLAUDE_ALLOWED_EGRESS: egressMode === "deny_all" ? "none" : allowedHostsCsv,
        FLAUDE_ALLOWED_EGRESS_HOSTS: allowedHostsCsv,
        FLAUDE_EGRESS_MODE: egressMode,
        FLAUDE_RUN_ID: input.jobId,
        FLAUDE_RUN_MANIFEST: manifestPath,
        FLAUDE_SANDBOX_ADAPTER: "managed_vendor",
        TMPDIR: workingDirectory,
      },
      shell: false,
    });

    activeExecutions.set(state.id, {
      cancel: async () => {
        canceled = true;
        child.kill("SIGTERM");
      },
      stdinSupported: true,
      writeInput: async ({ appendNewline, input: nextInput, inputId }) => {
        if (state.acceptedInputIds.includes(inputId)) {
          return true;
        }

        if (!child.stdin || child.stdin.destroyed || child.killed) {
          return false;
        }

        await new Promise<void>((resolvePromise, reject) => {
          child.stdin.write(appendNewline ? `${nextInput}\n` : nextInput, (error) => {
            if (error) {
              reject(error);
              return;
            }
            resolvePromise();
          });
        });

        state.acceptedInputIds = [...state.acceptedInputIds, inputId].slice(-20);
        state.updatedAt = new Date().toISOString();
        await persistExecution(state);
        return true;
      },
    });

    const queuedInputs = pendingInputs.get(state.id);
    if (queuedInputs?.length) {
      pendingInputs.delete(state.id);
      for (const queuedInput of queuedInputs) {
        if (state.acceptedInputIds.includes(queuedInput.inputId)) {
          continue;
        }
        const active = activeExecutions.get(state.id);
        if (!active?.writeInput) {
          break;
        }
        const accepted = await active.writeInput(queuedInput);
        if (!accepted) {
          break;
        }
      }
    }
    state.status = "running";
    state.updatedAt = new Date().toISOString();
    await persistExecution(state);

    const forward = async (chunk: Buffer | string) => {
      if (truncated) {
        return;
      }

      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.byteLength;
      const text = redactSensitiveText(buffer.toString("utf8"));

      if (totalBytes > (config.executionConfig.maxLogBytes ?? 256_000)) {
        truncated = true;
        state.logs.push(`${text}\n[log truncated after ${String(config.executionConfig.maxLogBytes ?? 256_000)} bytes]`);
        state.updatedAt = new Date().toISOString();
        void persistExecution(state);
        child.kill("SIGTERM");
        return;
      }

      state.logs.push(text);
      state.updatedAt = new Date().toISOString();
      void persistExecution(state);
    };

    child.stdout.on("data", (chunk) => {
      void forward(chunk);
    });
    child.stderr.on("data", (chunk) => {
      void forward(chunk);
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, config.executionConfig.maxWallTimeMs ?? 120_000);
    const cancellationInterval = setInterval(() => {
      if (!state.cancelRequested || timedOut || canceled) {
        return;
      }

      canceled = true;
      child.kill("SIGTERM");
    }, 250);

    let exitCode = 1;
    try {
      exitCode = await new Promise<number>((resolvePromise, reject) => {
        child.on("error", reject);
        child.on("close", (code) => resolvePromise(code ?? 1));
      });
    } finally {
      clearInterval(cancellationInterval);
      clearTimeout(timeout);
      activeExecutions.delete(state.id);
      pendingInputs.delete(state.id);
    }

    const durationMs = Date.now() - startedAt;
    const finalStatus = canceled ? "canceled" : timedOut ? "timed_out" : exitCode === 0 ? "succeeded" : "failed";

    try {
      await cleanupExecutionWorkspace(config.executionConfig, input.jobId);
    } catch (error) {
      cleanupError = error instanceof Error ? error.message : "Workspace cleanup failed.";
    }

    const finalManifest: ExecutionRunManifest = {
      ...baseManifest,
      cleanupError,
      cleanupStatus: cleanupError ? "failed" : "completed",
      durationMs,
      exitCode,
      finishedAt: new Date().toISOString(),
      logBytes: totalBytes,
      status: finalStatus,
      timedOut,
      truncated,
    };
    await persistRunManifest(manifestPath, finalManifest);

    if (cleanupError) {
      throw createExecutionError("cleanup_failed", cleanupError);
    }

    return {
      adapterKind: "managed_vendor",
      canceled,
      cleanupError: null,
      cleanupStatus: "completed",
      durationMs,
      executionPolicy: input.executionPolicy ?? createDenyAllExecutionPolicy("managed_vendor_default"),
      executorKind: "local_process",
      exitCode,
      logBytes: totalBytes,
      manifestPath,
      timedOut,
      truncated,
      workingDirectory,
    } satisfies SandboxRunResult;
  };

  const runManagedExecution = async (input: SandboxRunInput, state: ExecutionState) => {
    const runDirectory = join(config.executionConfig.storageRoot, "runs", input.jobId);
    const manifestPath = join(runDirectory, "manifest.json");
    const workingDirectory = "/vercel/sandbox";
    const baseManifest = createBaseManifest(input, state, workingDirectory);
    const [command, ...args] = tokenizeCommand(input.command);
    if (!command) {
      throw createExecutionError("policy_blocked", "Command missing executable.");
    }
    const allowedHostsCsv = input.executionPolicy?.egress.allowedHosts.join(",") ?? "";
    const egressMode = input.executionPolicy?.egress.mode ?? "deny_all";

    await persistRunManifest(manifestPath, baseManifest);

    const startedAt = Date.now();
    let totalBytes = 0;
    let canceled = false;
    let truncated = false;
    let timedOut = false;
    let cleanupError: string | null = null;

    const sandbox = await Sandbox.create({
      networkPolicy: toNetworkPolicy(input.executionPolicy ?? createDenyAllExecutionPolicy("managed_vendor_default")),
      projectId: config.vercelSandbox!.projectId,
      resources: {
        vcpus: config.vercelSandbox?.vcpus ?? 1,
      },
      runtime: config.vercelSandbox?.runtime,
      teamId: config.vercelSandbox!.teamId,
      timeout: config.vercelSandbox?.timeoutMs ?? config.executionConfig.maxWallTimeMs ?? 120_000,
      token: config.vercelSandbox!.token,
    });

    await sandbox.writeFiles(
      input.files.map((file) => ({
        content: Buffer.from(file.content, "utf8"),
        path: file.path,
      })),
    );
    const commandHandle = await sandbox.runCommand({
      args,
      cmd: command,
      cwd: workingDirectory,
      detached: true,
      env: {
        FLAUDE_ALLOWED_EGRESS: egressMode === "deny_all" ? "none" : allowedHostsCsv,
        FLAUDE_ALLOWED_EGRESS_HOSTS: allowedHostsCsv,
        FLAUDE_EGRESS_MODE: egressMode,
        FLAUDE_RUN_ID: input.jobId,
        FLAUDE_SANDBOX_ADAPTER: "managed_vendor",
      },
    });

    const terminateSandbox = async (markCanceled: boolean) => {
      if (markCanceled) {
        canceled = true;
      }
      await commandHandle.kill("SIGTERM").catch(() => undefined);
      await sandbox.stop({ blocking: true }).catch(() => undefined);
    };

    activeExecutions.set(state.id, {
      cancel: async () => terminateSandbox(true),
      stdinSupported: false,
    });
    state.status = "running";
    state.updatedAt = new Date().toISOString();
    await persistExecution(state);

    const logStream = (async () => {
      for await (const log of commandHandle.logs()) {
        if (truncated) {
          continue;
        }

        const line = redactSensitiveText(log.data);
        totalBytes += Buffer.byteLength(line, "utf8");
        if (totalBytes > (config.executionConfig.maxLogBytes ?? 256_000)) {
          truncated = true;
          state.logs.push(`[log truncated after ${String(config.executionConfig.maxLogBytes ?? 256_000)} bytes]`);
          state.updatedAt = new Date().toISOString();
          void persistExecution(state);
          await terminateSandbox(false);
          return;
        }

        state.logs.push(line);
        state.updatedAt = new Date().toISOString();
        void persistExecution(state);
      }
    })();

    const timeout = setTimeout(() => {
      timedOut = true;
      void terminateSandbox(false);
    }, config.executionConfig.maxWallTimeMs ?? 120_000);
    const cancellationInterval = setInterval(() => {
      if (!state.cancelRequested || timedOut || canceled) {
        return;
      }

      void terminateSandbox(true);
    }, 250);

    let exitCode = 1;
    try {
      const finished = await commandHandle.wait();
      await logStream;
      exitCode = finished.exitCode;
    } finally {
      clearInterval(cancellationInterval);
      clearTimeout(timeout);
      activeExecutions.delete(state.id);
      pendingInputs.delete(state.id);
    }

    try {
      await sandbox.stop({ blocking: true });
    } catch (error) {
      cleanupError = error instanceof Error ? error.message : "Managed sandbox cleanup failed.";
    }

    const durationMs = Date.now() - startedAt;
    const finalStatus = canceled ? "canceled" : timedOut ? "timed_out" : exitCode === 0 ? "succeeded" : "failed";
    const finalManifest: ExecutionRunManifest = {
      ...baseManifest,
      cleanupError,
      cleanupStatus: cleanupError ? "failed" : "completed",
      durationMs,
      exitCode,
      finishedAt: new Date().toISOString(),
      logBytes: totalBytes,
      status: finalStatus,
      timedOut,
      truncated,
    };
    await persistRunManifest(manifestPath, finalManifest);

    if (cleanupError) {
      throw createExecutionError("cleanup_failed", cleanupError);
    }

    return {
      adapterKind: "managed_vendor",
      canceled,
      cleanupError: null,
      cleanupStatus: "completed",
      durationMs,
      executionPolicy: input.executionPolicy ?? createDenyAllExecutionPolicy("managed_vendor_default"),
      executorKind: "managed_vendor",
      exitCode,
      logBytes: totalBytes,
      manifestPath,
      timedOut,
      truncated,
      workingDirectory,
    } satisfies SandboxRunResult;
  };

  const runExecution = (input: SandboxRunInput, state: ExecutionState) => {
    void (async () => {
      try {
        const result =
          config.executorKind === "managed_vendor"
            ? await runManagedExecution(input, state)
            : await runLocalExecution(input, state);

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
        activeExecutions.delete(state.id);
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
            postSpawnInputSupported: config.executorKind === "local_process",
            ptySupported: false,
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
        const input = validateExecutionInput(parseExecutionCreateBody(rawBody), {
          allowlistEgressSupported: config.allowlistEgressSupported,
          executorKind: config.executorKind,
        });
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
          acceptedInputIds: [],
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

      const executionMatch = url.pathname.match(/^\/v1\/executions\/([^/]+)(?:\/cancel|\/input)?$/);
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
          const active = activeExecutions.get(state.id);
          if (active) {
            await active.cancel().catch(() => undefined);
          }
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

        if (request.method === "POST" && url.pathname.endsWith("/input")) {
          const payload = parseExecutionInputBody(rawBody);
          const active = activeExecutions.get(state.id);
          const queued = pendingInputs.get(state.id) ?? [];
          const canQueueLocalInput =
            config.executorKind === "local_process" &&
            (state.status === "queued" || state.status === "running") &&
            !state.cancelRequested &&
            !state.result &&
            !state.error;
          const queuePendingInput = () => {
            const alreadyQueued =
              queued.some((queuedInput) => queuedInput.inputId === payload.inputId) ||
              state.acceptedInputIds.includes(payload.inputId);
            if (!alreadyQueued) {
              pendingInputs.set(state.id, [...queued, payload].slice(-20));
            }
            json(response, 200, {
              accepted: true,
              execution: buildSnapshotExecutionPayload(state, {
                allowlistEgressSupported: config.allowlistEgressSupported,
                executorKind: config.executorKind,
              }),
              nextCursor: state.logs.length,
            });
          };
          if (
            !active &&
            canQueueLocalInput
          ) {
            queuePendingInput();
            return;
          }

          if (!active?.stdinSupported || !active.writeInput) {
            json(response, 409, {
              error: {
                code: "stdin_unsupported",
                message: "This sandbox execution does not support post-spawn input.",
              },
            });
            return;
          }

          const accepted = await active.writeInput(payload);
          if (!accepted) {
            if (canQueueLocalInput) {
              queuePendingInput();
              return;
            }
            json(response, 409, {
              error: {
                code: "input_unavailable",
                message: "Sandbox execution is not currently accepting input.",
              },
            });
            return;
          }

          json(response, 200, {
            accepted: true,
            execution: buildSnapshotExecutionPayload(state, {
              allowlistEgressSupported: config.allowlistEgressSupported,
              executorKind: config.executorKind,
            }),
            nextCursor: state.logs.length,
          });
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
      const statusCode =
        code === "bad_request"
          ? 400
          : code === "payload_too_large"
            ? 413
            : code === "policy_blocked" || code === "network_unavailable"
              ? 403
              : 500;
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
      await Promise.allSettled([...activeExecutions.values()].map((execution) => execution.cancel().catch(() => undefined)));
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
