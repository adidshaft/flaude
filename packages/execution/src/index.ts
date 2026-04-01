import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Project, ProjectFile, RemoteExecutionJournal } from "@flaude/contracts";
import {
  classifyCommand,
  createSignedRequestHeaders,
  defaultWorkspaceLimits,
  redactSensitiveText,
  requiresAllowlistEgress,
} from "@flaude/security";

export type ExecutionConfig = {
  storageRoot: string;
  maxWallTimeMs?: number;
  maxLogBytes?: number;
  adapterKind?: SandboxAdapterKind;
  adapter?: SandboxAdapter;
  managedVendor?: ManagedVendorExecutionConfig;
};

export type SandboxAdapterKind = "local_process" | "managed_vendor";
export type SandboxEgressMode = "deny_all" | "allowlist";

export type ManagedVendorExecutionConfig = {
  allowlistEgressSupported?: boolean;
  executorKind?: SandboxAdapterKind;
  identityTokenAudience?: string;
  identityTokenProvider?: (audience: string) => Promise<string>;
  pollIntervalMs?: number;
  requestTimeoutMs?: number;
  serviceUrl: string;
  sharedSecret: string;
};

export type SandboxExecutionPolicy = {
  egress: {
    allowedHosts: string[];
    mode: SandboxEgressMode;
    reason: string;
  };
};

type NormalizedSandboxRunInput = SandboxRunInput & {
  executionPolicy: SandboxExecutionPolicy;
};

type SandboxAdapterExecutionContext = {
  classification: ReturnType<typeof classifyCommand>;
  lifecycle?: SandboxExecutionLifecycleCallbacks;
  onLog: (line: string) => Promise<void> | void;
  resumeRemoteExecution?: ResumableRemoteExecution | null;
  shouldCancel?: () => Promise<boolean> | boolean;
};

export type RemoteExecutionLifecycleUpdate = Partial<RemoteExecutionJournal> &
  Pick<RemoteExecutionJournal, "executionId">;

export type ResumableRemoteExecution = Pick<
  RemoteExecutionJournal,
  "cancelDispatchedAt" | "cursor" | "executionId"
>;

export type SandboxExecutionLifecycleCallbacks = {
  onAccepted?: (journal: RemoteExecutionJournal) => Promise<void> | void;
  onCancelSent?: (update: RemoteExecutionLifecycleUpdate) => Promise<void> | void;
  onPoll?: (update: RemoteExecutionLifecycleUpdate) => Promise<void> | void;
};

type ResolvedExecutionConfig = {
  adapter: SandboxAdapter;
  adapterKind: SandboxAdapterKind;
  managedVendor: ManagedVendorExecutionConfig | null;
  maxLogBytes: number;
  maxWallTimeMs: number;
  storageRoot: string;
};

export type SandboxAdapter = {
  execute: (
    config: ResolvedExecutionConfig,
    input: NormalizedSandboxRunInput,
    context: SandboxAdapterExecutionContext,
  ) => Promise<SandboxRunResult>;
  kind: SandboxAdapterKind;
};

export type SandboxRunInput = {
  workspaceId: string;
  jobId: string;
  command: string;
  project: Project | null;
  files: ProjectFile[];
  executionPolicy?: SandboxExecutionPolicy;
};

export type SandboxRunResult = {
  adapterKind: SandboxAdapterKind;
  executorKind: SandboxAdapterKind;
  executionPolicy: SandboxExecutionPolicy;
  canceled: boolean;
  exitCode: number;
  timedOut: boolean;
  truncated: boolean;
  workingDirectory: string;
  manifestPath: string;
  cleanupStatus: "completed" | "failed";
  cleanupError: string | null;
  logBytes: number;
  durationMs: number;
};

export type BuildResult = {
  artifactKind: "build" | "preview";
  buildDirectory: string;
  contentType: string;
  entryFile: string;
  bytes: number;
  fileCount: number;
  manifestPath: string;
  relativePath: string;
  sourceDigest: string;
};

export type DeployResult = {
  absolutePath: string;
  bytes: number;
  contentType: string;
  entryFile: string;
  manifestPath: string;
  relativePath: string;
};

function requireProject(project: Project | null | undefined, operation: string) {
  if (!project) {
    throw createExecutionError("stale_state", `${operation} requires a project.`);
  }

  return project;
}

export type ExecutionRunManifest = {
  adapterKind: SandboxAdapterKind;
  executorKind: SandboxAdapterKind;
  jobId: string;
  workspaceId: string;
  projectId: string | null;
  command: string;
  executable: string;
  createdAt: string;
  finishedAt: string | null;
  status: "running" | "succeeded" | "failed" | "timed_out" | "canceled";
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
  logBytes: number;
  durationMs: number;
  requiresApproval: boolean;
  riskFlags: string[];
  cleanupStatus: "pending" | "completed" | "failed";
  cleanupError: string | null;
  workspaceDir: string;
  fileCount: number;
  sourceDigest: string;
  executionPolicy: SandboxExecutionPolicy;
};

export type ArtifactManifest = {
  artifactKind: "build" | "preview" | "deploy";
  jobId: string;
  workspaceId: string;
  projectId: string | null;
  projectName: string | null;
  createdAt: string;
  status: "ready";
  entryFile: string;
  fileCount: number;
  sourceDigest: string;
  bytes: number;
  relativePath: string;
  contentType: string;
};

function tokenizeCommand(command: string) {
  return command.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((part) => part.replaceAll('"', "")) ?? [];
}

function getConfig(config: ExecutionConfig) {
  const adapterKind = config.adapterKind ?? config.adapter?.kind ?? "local_process";
  const managedVendor = resolveManagedVendorConfig(config.managedVendor);
  return {
    adapter: resolveSandboxAdapter(config, adapterKind, managedVendor),
    adapterKind,
    managedVendor,
    maxLogBytes: config.maxLogBytes ?? defaultWorkspaceLimits.maxLogBytes,
    maxWallTimeMs: config.maxWallTimeMs ?? defaultWorkspaceLimits.maxWallTimeMs,
    storageRoot: resolve(config.storageRoot),
  };
}

function createExecutionError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

const managedVendorUnavailableAdapter: SandboxAdapter = {
  async execute() {
    throw createExecutionError(
      "adapter_unavailable",
      "The managed sandbox adapter is not configured in this environment.",
    );
  },
  kind: "managed_vendor",
};

function resolveManagedVendorConfig(
  config?: ManagedVendorExecutionConfig,
): ManagedVendorExecutionConfig | null {
  if (!config?.serviceUrl || !config.sharedSecret) {
    return null;
  }

  return {
    allowlistEgressSupported: Boolean(config.allowlistEgressSupported),
    executorKind: config.executorKind ?? "local_process",
    identityTokenAudience: config.identityTokenAudience ?? inferIdentityTokenAudience(config.serviceUrl),
    identityTokenProvider: config.identityTokenProvider,
    pollIntervalMs: config.pollIntervalMs ?? 250,
    requestTimeoutMs: config.requestTimeoutMs ?? 30_000,
    serviceUrl: config.serviceUrl.replace(/\/$/, ""),
    sharedSecret: config.sharedSecret,
  };
}

function inferIdentityTokenAudience(serviceUrl: string) {
  try {
    const url = new URL(serviceUrl);
    return url.hostname.endsWith(".run.app") ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

function resolveSandboxAdapter(
  config: ExecutionConfig,
  adapterKind: SandboxAdapterKind,
  managedVendor: ManagedVendorExecutionConfig | null,
) {
  if (config.adapter) {
    if (config.adapter.kind !== adapterKind) {
      throw createExecutionError(
        "stale_state",
        `Configured sandbox adapter '${config.adapter.kind}' does not match requested kind '${adapterKind}'.`,
      );
    }
    return config.adapter;
  }

  if (adapterKind === "managed_vendor") {
    return managedVendor ? createManagedVendorSandboxAdapter(managedVendor) : managedVendorUnavailableAdapter;
  }

  return localProcessSandboxAdapter;
}

function normalizeAllowedHosts(allowedHosts: string[]) {
  const normalized = allowedHosts
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  for (const host of normalized) {
    if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(host)) {
      throw createExecutionError("policy_blocked", `Egress host '${host}' is not a valid allowlist target.`);
    }
  }

  return Array.from(new Set(normalized)).sort();
}

export type NormalizeExecutionPolicyOptions = {
  adapterKind: SandboxAdapterKind;
  allowlistEgressSupported?: boolean;
  executorKind?: SandboxAdapterKind;
};

export function normalizeExecutionPolicy(
  policy: SandboxExecutionPolicy | undefined,
  options: NormalizeExecutionPolicyOptions,
): SandboxExecutionPolicy {
  const mode = policy?.egress.mode ?? "deny_all";
  const allowedHosts = normalizeAllowedHosts(policy?.egress.allowedHosts ?? []);
  const reason = policy?.egress.reason?.trim() || "default_deny_all";
  const executorKind = options.executorKind ?? options.adapterKind;

  if (mode === "deny_all" && allowedHosts.length > 0) {
    throw createExecutionError("policy_blocked", "Deny-all egress policy cannot declare allowed hosts.");
  }

  if (mode === "allowlist" && allowedHosts.length === 0) {
    throw createExecutionError("policy_blocked", "Allowlist egress policy requires at least one host.");
  }

  if (executorKind === "local_process" && mode === "allowlist") {
    throw createExecutionError(
      "network_unavailable",
      "The selected executor cannot honor allowlist egress. Use a managed isolated sandbox.",
    );
  }

  if (options.adapterKind === "managed_vendor" && mode === "allowlist" && !options.allowlistEgressSupported) {
    throw createExecutionError(
      "network_unavailable",
      "The managed sandbox service is not configured to honor allowlist egress.",
    );
  }

  return {
    egress: {
      allowedHosts,
      mode,
      reason,
    },
  };
}

function assertCommandMatchesExecutionPolicy(
  classification: ReturnType<typeof classifyCommand>,
  executionPolicy: SandboxExecutionPolicy,
) {
  if (requiresAllowlistEgress(classification) && executionPolicy.egress.mode !== "allowlist") {
    throw createExecutionError(
      "network_unavailable",
      "Package-manager workflows require explicit allowlist egress on an isolated executor.",
    );
  }
}

export function createDenyAllExecutionPolicy(reason = "default_deny_all"): SandboxExecutionPolicy {
  return {
    egress: {
      allowedHosts: [],
      mode: "deny_all",
      reason,
    },
  };
}

export function createAllowlistExecutionPolicy(
  allowedHosts: string[],
  reason = "managed_allowlist_required",
): SandboxExecutionPolicy {
  return {
    egress: {
      allowedHosts,
      mode: "allowlist",
      reason,
    },
  };
}

function hashContent(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function fingerprintFiles(files: ProjectFile[]) {
  return hashContent(
    files
      .map((file) => `${file.path}\u0000${file.content.length}\u0000${file.content}`)
      .sort()
      .join("\n"),
  );
}

function safeChildPath(root: string, child: string, label: string) {
  const base = resolve(root);
  const target = resolve(base, child);
  const relation = relative(base, target);

  if (relation === "" || relation.startsWith("..") || isAbsolute(relation)) {
    throw createExecutionError("policy_blocked", `${label} escapes the execution root.`);
  }

  return target;
}

async function writeJsonFile(path: string, payload: unknown) {
  await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function persistRunManifest(path: string, manifest: ExecutionRunManifest) {
  await mkdir(dirname(path), { recursive: true });
  await writeJsonFile(path, manifest);
}

function buildManagedVendorPath(executionId: string, cursor?: number) {
  if (typeof cursor === "number") {
    return `/v1/executions/${encodeURIComponent(executionId)}?cursor=${cursor}`;
  }

  return `/v1/executions/${encodeURIComponent(executionId)}`;
}

function buildManagedVendorInputPath(executionId: string) {
  return `/v1/executions/${encodeURIComponent(executionId)}/input`;
}

async function managedVendorRequest<T>(
  config: ManagedVendorExecutionConfig,
  method: "GET" | "POST",
  path: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  const body = payload ? JSON.stringify(payload) : "";
  const headers = createSignedRequestHeaders({
    body,
    method,
    path,
    secret: config.sharedSecret,
  });
  const authHeaders = await getManagedVendorAuthHeaders(config);

  let response: Response;
  try {
    response = await fetch(`${config.serviceUrl}${path}`, {
      body: body || undefined,
      headers: {
        ...authHeaders,
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      method,
      signal: AbortSignal.timeout(config.requestTimeoutMs ?? 30_000),
    });
  } catch (error) {
    throw createExecutionError(
      "adapter_unavailable",
      error instanceof Error ? error.message : "Managed sandbox service request failed.",
    );
  }

  const raw = await response.text();
  const parsed = raw ? tryParseJson(raw) : null;

  if (!response.ok) {
    const errorPayload = parsed && typeof parsed === "object" && "error" in parsed ? parsed.error : null;
    const errorCode =
      errorPayload && typeof errorPayload === "object" && "code" in errorPayload && typeof errorPayload.code === "string"
        ? errorPayload.code
        : "adapter_unavailable";
    const message =
      errorPayload && typeof errorPayload === "object" && "message" in errorPayload && typeof errorPayload.message === "string"
        ? errorPayload.message
        : `Managed sandbox request failed with status ${response.status}.`;
    throw createExecutionError(errorCode, message);
  }

  return parsed as T;
}

function tryParseJson(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

const identityTokenCache = new Map<string, { expiresAtMs: number; token: string }>();

async function getManagedVendorAuthHeaders(config: ManagedVendorExecutionConfig) {
  const token = await getManagedVendorIdentityToken(config);
  return token ? { authorization: `Bearer ${token}` } : {};
}

async function getManagedVendorIdentityToken(config: ManagedVendorExecutionConfig) {
  if (!config.identityTokenAudience) {
    return null;
  }

  const audience = config.identityTokenAudience;
  const cached = identityTokenCache.get(audience);
  if (cached && cached.expiresAtMs > Date.now() + 60_000) {
    return cached.token;
  }

  let token: string;
  try {
    token = config.identityTokenProvider
      ? await config.identityTokenProvider(audience)
      : await fetchGoogleServiceIdentityToken(audience);
  } catch (error) {
    throw createExecutionError(
      "adapter_unavailable",
      error instanceof Error ? error.message : "Unable to obtain managed sandbox identity token.",
    );
  }

  identityTokenCache.set(audience, {
    expiresAtMs: parseJwtExpiry(token) ?? Date.now() + 5 * 60 * 1000,
    token,
  });
  return token;
}

async function fetchGoogleServiceIdentityToken(audience: string) {
  const response = await fetch(
    `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}&format=full`,
    {
      headers: {
        "Metadata-Flavor": "Google",
      },
      signal: AbortSignal.timeout(5_000),
    },
  );

  if (!response.ok) {
    throw new Error(`Managed sandbox identity token request failed with status ${response.status}.`);
  }

  const token = await response.text();
  if (!token) {
    throw new Error("Managed sandbox identity token request returned an empty token.");
  }

  return token;
}

function parseJwtExpiry(token: string) {
  const parts = token.split(".");
  if (parts.length < 2) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(parts[1] ?? "", "base64url").toString("utf8")) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function delay(ms: number) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function resolveCancellationRequest(shouldCancel?: () => Promise<boolean> | boolean) {
  if (!shouldCancel) {
    return false;
  }

  try {
    return await Promise.resolve(shouldCancel());
  } catch {
    return false;
  }
}

type ManagedVendorExecutionStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "timed_out"
  | "canceled";

type ManagedVendorExecutionResponse = {
  execution: {
    allowlistEgressSupported: boolean;
    executorKind: SandboxAdapterKind;
    id: string;
    status: ManagedVendorExecutionStatus;
  };
  error?: {
    code: string;
    message: string;
  } | null;
  logs?: string[];
  nextCursor?: number;
  result?: SandboxRunResult | null;
};

export async function sendManagedVendorExecutionInput(
  config: ManagedVendorExecutionConfig,
  executionId: string,
  payload: {
    appendNewline?: boolean;
    input: string;
    inputId?: string;
  },
) {
  return managedVendorRequest<{
    accepted: boolean;
    execution: {
      allowlistEgressSupported: boolean;
      executorKind: SandboxAdapterKind;
      id: string;
      status: ManagedVendorExecutionStatus;
    };
    nextCursor?: number;
  }>(config, "POST", buildManagedVendorInputPath(executionId), payload);
}

function createManagedVendorSandboxAdapter(config: ManagedVendorExecutionConfig): SandboxAdapter {
  return {
    async execute(_resolvedConfig, input, context) {
      if (input.executionPolicy.egress.mode === "allowlist" && !config.allowlistEgressSupported) {
        throw createExecutionError(
          "network_unavailable",
          "The managed sandbox service is not configured to honor allowlist egress.",
        );
      }

      let executionId = context.resumeRemoteExecution?.executionId ?? null;
      let cursor = context.resumeRemoteExecution?.cursor ?? 0;
      let cancelSent = Boolean(context.resumeRemoteExecution?.cancelDispatchedAt);

      if (!executionId) {
        const createResponse = await managedVendorRequest<ManagedVendorExecutionResponse>(config, "POST", "/v1/executions", {
          input,
        });
        executionId = createResponse.execution.id;
        await context.lifecycle?.onAccepted?.({
          acceptedAt: new Date().toISOString(),
          adapterKind: "managed_vendor",
          cancelDispatchedAt: null,
          cancelRequestedAt: null,
          cursor,
          executionId,
          executorKind: createResponse.execution.executorKind,
          lastErrorCode: null,
          lastErrorMessage: null,
          lastPolledAt: null,
          remoteStatus: createResponse.execution.status,
        });
      }

      while (true) {
        if (!cancelSent && (await resolveCancellationRequest(context.shouldCancel))) {
          await managedVendorRequest<ManagedVendorExecutionResponse>(
            config,
            "POST",
            `${buildManagedVendorPath(executionId)}/cancel`,
            {},
          )
            .then(async () => {
              cancelSent = true;
              await context.lifecycle?.onCancelSent?.({
                cancelDispatchedAt: new Date().toISOString(),
                executionId,
              });
            })
            .catch(() => undefined);
        }

        const response = await managedVendorRequest<ManagedVendorExecutionResponse>(
          config,
          "GET",
          buildManagedVendorPath(executionId, cursor),
        );
        for (const line of response.logs ?? []) {
          await context.onLog(line);
        }
        cursor = response.nextCursor ?? cursor;
        const polledAt = new Date().toISOString();

        await context.lifecycle?.onPoll?.({
          cursor,
          executionId,
          executorKind: response.execution.executorKind,
          lastErrorCode: response.error?.code ?? null,
          lastErrorMessage: response.error?.message ?? null,
          lastPolledAt: polledAt,
          remoteStatus: response.execution.status,
        });

        if (response.error) {
          throw createExecutionError(response.error.code, response.error.message);
        }

        if (response.execution.status === "queued" || response.execution.status === "running") {
          await delay(config.pollIntervalMs ?? 250);
          continue;
        }

        if (!response.result) {
          throw createExecutionError(
            "stale_state",
            "Managed sandbox execution finished without a terminal result payload.",
          );
        }

        return {
          ...response.result,
          adapterKind: "managed_vendor",
          executorKind: response.execution.executorKind,
        };
      }
    },
    kind: "managed_vendor",
  };
}

export async function materializeProjectWorkspace(
  config: Pick<ExecutionConfig, "storageRoot">,
  jobId: string,
  files: ProjectFile[],
) {
  const resolved = getConfig(config);
  const workspaceDir = join(resolved.storageRoot, "runs", jobId, "workspace");
  await rm(workspaceDir, { recursive: true, force: true });
  await mkdir(workspaceDir, { recursive: true });

  for (const file of files) {
    const target = safeChildPath(workspaceDir, file.path, `Project file '${file.path}'`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }

  return workspaceDir;
}

export async function cleanupExecutionWorkspace(config: Pick<ExecutionConfig, "storageRoot">, jobId: string) {
  const resolved = getConfig(config);
  const workspaceDir = join(resolved.storageRoot, "runs", jobId, "workspace");
  await rm(workspaceDir, { recursive: true, force: true });
  return { workspaceDir };
}

export async function executeSandboxCommand(
  config: ExecutionConfig,
  input: SandboxRunInput,
  onLog: (line: string) => Promise<void> | void,
  shouldCancel?: () => Promise<boolean> | boolean,
  options?: {
    lifecycle?: SandboxExecutionLifecycleCallbacks;
    resumeRemoteExecution?: ResumableRemoteExecution | null;
  },
): Promise<SandboxRunResult> {
  const resolved = getConfig(config);
  const executionPolicy = normalizeExecutionPolicy(input.executionPolicy, {
    adapterKind: resolved.adapterKind,
    allowlistEgressSupported: Boolean(resolved.managedVendor?.allowlistEgressSupported),
    executorKind: resolved.managedVendor?.executorKind ?? resolved.adapterKind,
  });
  const classification = classifyCommand(input.command, {
    adapterKind: resolved.adapterKind,
    allowlistEgressSupported: Boolean(resolved.managedVendor?.allowlistEgressSupported),
    executorKind: resolved.managedVendor?.executorKind ?? "local_process",
  });
  if (!classification.allowed) {
    throw Object.assign(new Error(classification.reason ?? "Command blocked by policy."), {
      code: "policy_blocked",
      classification,
    });
  }
  assertCommandMatchesExecutionPolicy(classification, executionPolicy);

  return resolved.adapter.execute(
    resolved,
    {
      ...input,
      executionPolicy,
    },
    {
      classification,
      lifecycle: options?.lifecycle,
      onLog,
      resumeRemoteExecution: options?.resumeRemoteExecution ?? null,
      shouldCancel,
    },
  );
}

async function executeWithLocalProcessAdapter(
  config: ResolvedExecutionConfig,
  input: NormalizedSandboxRunInput,
  context: SandboxAdapterExecutionContext,
): Promise<SandboxRunResult> {
  const workingDirectory = await materializeProjectWorkspace(config, input.jobId, input.files);
  const runDirectory = join(config.storageRoot, "runs", input.jobId);
  const manifestPath = join(runDirectory, "manifest.json");
  const [command, ...args] = tokenizeCommand(input.command);
  if (!command) {
    throw createExecutionError("policy_blocked", "Command missing executable.");
  }

  let totalBytes = 0;
  let canceled = false;
  let cancelCheckInFlight = false;
  let truncated = false;
  let timedOut = false;
  const startedAt = Date.now();
  const sourceDigest = fingerprintFiles(input.files);
  const baseManifest: ExecutionRunManifest = {
    adapterKind: config.adapterKind,
    cleanupError: null,
    cleanupStatus: "pending",
    command: redactSensitiveText(input.command),
    createdAt: new Date().toISOString(),
    durationMs: 0,
    executable: command,
    executorKind: "local_process",
    exitCode: null,
    fileCount: input.files.length,
    finishedAt: null,
    jobId: input.jobId,
    logBytes: 0,
    projectId: input.project ? input.project.id : null,
    requiresApproval: context.classification.requiresApproval,
    riskFlags: context.classification.riskFlags,
    sourceDigest,
    status: "running",
    timedOut: false,
    truncated: false,
    workspaceDir: workingDirectory,
    workspaceId: input.workspaceId,
    executionPolicy: input.executionPolicy,
  };
  await persistRunManifest(manifestPath, baseManifest);

  let exitCode = 1;
  let cleanupError: string | null = null;

  try {
    const child = spawn(command, args, {
      cwd: workingDirectory,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: workingDirectory,
        NODE_ENV: "production",
        FLAUDE_ALLOWED_EGRESS:
          input.executionPolicy.egress.mode === "deny_all" ? "none" : input.executionPolicy.egress.allowedHosts.join(","),
        FLAUDE_ALLOWED_EGRESS_HOSTS: input.executionPolicy.egress.allowedHosts.join(","),
        FLAUDE_EGRESS_MODE: input.executionPolicy.egress.mode,
        FLAUDE_RUN_ID: input.jobId,
        FLAUDE_RUN_MANIFEST: manifestPath,
        FLAUDE_SANDBOX_ADAPTER: config.adapterKind,
        TMPDIR: workingDirectory,
      },
      shell: false,
    });

    const forward = async (chunk: Buffer) => {
      if (truncated) {
        return;
      }

      totalBytes += chunk.byteLength;
      const text = redactSensitiveText(chunk.toString("utf8"));

      if (totalBytes > config.maxLogBytes) {
        truncated = true;
        await context.onLog(`${text}\n[log truncated after ${config.maxLogBytes} bytes]`);
        child.kill("SIGTERM");
        return;
      }

      await context.onLog(text);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      void forward(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      void forward(chunk);
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, config.maxWallTimeMs);
    const cancellationInterval = setInterval(() => {
      if (!context.shouldCancel || cancelCheckInFlight || timedOut || canceled) {
        return;
      }

      cancelCheckInFlight = true;
      void resolveCancellationRequest(context.shouldCancel)
        .then((result) => {
          if (result) {
            canceled = true;
            child.kill("SIGTERM");
          }
        })
        .finally(() => {
          cancelCheckInFlight = false;
        });
    }, 250);

    try {
      exitCode = await new Promise<number>((resolvePromise, reject) => {
        child.on("error", reject);
        child.on("close", (code) => resolvePromise(code ?? 1));
      });
    } finally {
      clearInterval(cancellationInterval);
      clearTimeout(timeout);
    }
  } catch (error) {
    exitCode = 1;
    const message = error instanceof Error ? error.message : "Sandbox execution failed.";
    cleanupError = message;
    await persistRunManifest(manifestPath, {
      ...baseManifest,
      cleanupError,
      cleanupStatus: "failed",
      durationMs: Date.now() - startedAt,
      exitCode,
      finishedAt: new Date().toISOString(),
      logBytes: totalBytes,
      status: canceled ? "canceled" : "failed",
      timedOut,
      truncated,
    });
    throw error;
  }

  const durationMs = Date.now() - startedAt;
  const finalStatus = canceled ? "canceled" : timedOut ? "timed_out" : exitCode === 0 ? "succeeded" : "failed";

  try {
    await cleanupExecutionWorkspace(config, input.jobId);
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
    adapterKind: config.adapterKind,
    cleanupError: null,
    cleanupStatus: "completed",
    executorKind: "local_process",
    executionPolicy: input.executionPolicy,
    durationMs,
    exitCode,
    logBytes: totalBytes,
    manifestPath,
    canceled,
    timedOut,
    truncated,
    workingDirectory,
  };
}

const localProcessSandboxAdapter: SandboxAdapter = {
  execute: executeWithLocalProcessAdapter,
  kind: "local_process",
};

export async function buildStaticPreview(
  config: ExecutionConfig,
  workspaceId: string,
  jobId: string,
  project: Project,
  files: ProjectFile[],
  onLog: (line: string) => Promise<void> | void,
): Promise<BuildResult> {
  const resolved = getConfig(config);
  const scopedProject = requireProject(project, "Static preview builds");
  const buildDirectory = join(resolved.storageRoot, "artifacts", jobId, "preview");
  await rm(buildDirectory, { recursive: true, force: true });
  await mkdir(buildDirectory, { recursive: true });
  const sourceDigest = fingerprintFiles(files);

  for (const file of files) {
    const target = safeChildPath(buildDirectory, file.path, `Project file '${file.path}'`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }

  const entryFile = join(buildDirectory, "index.html");
  try {
    await stat(entryFile);
  } catch {
    await writeFile(
      entryFile,
      `<!doctype html><html><body><h1>${scopedProject.name}</h1><p>No index.html found, so Flaude generated a placeholder preview.</p></body></html>`,
      "utf8",
    );
  }

  const bytes = (await stat(entryFile)).size;
  const manifestPath = join(buildDirectory, "artifact-manifest.json");
  const relativePath = join("artifacts", jobId, "preview", "index.html");
  const manifest: ArtifactManifest = {
    artifactKind: "preview",
    bytes,
    contentType: "text/html",
    createdAt: new Date().toISOString(),
    entryFile: "index.html",
    fileCount: files.length,
    jobId,
    projectId: scopedProject.id,
    projectName: scopedProject.name,
    relativePath,
    sourceDigest,
    status: "ready",
    workspaceId,
  };
  await writeJsonFile(manifestPath, manifest);
  await onLog(`Built static preview artifact at ${entryFile}`);
  return {
    artifactKind: "preview",
    buildDirectory,
    bytes,
    contentType: "text/html",
    entryFile,
    fileCount: files.length,
    manifestPath,
    relativePath,
    sourceDigest,
  };
}

async function createTarball(sourceDirectory: string, destinationPath: string) {
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn("tar", ["-czf", destinationPath, "-C", sourceDirectory, "."], {
      shell: false,
    });
    let stderr = "";

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
        return;
      }

      reject(
        createExecutionError(
          "package_failed",
          stderr.trim().length > 0
            ? stderr.trim()
            : `Packaging command failed with exit code ${String(code ?? 1)}.`,
        ),
      );
    });
  });
}

export async function buildCloudServicePackage(
  config: ExecutionConfig,
  workspaceId: string,
  jobId: string,
  project: Project,
  files: ProjectFile[],
  onLog: (line: string) => Promise<void> | void,
): Promise<BuildResult> {
  const resolved = getConfig(config);
  const scopedProject = requireProject(project, "Cloud-service package builds");
  const buildDirectory = join(resolved.storageRoot, "artifacts", jobId, "build");
  const stagingJobId = `${jobId}_package`;
  const stagingDirectory = await materializeProjectWorkspace(config, stagingJobId, files);
  await rm(buildDirectory, { recursive: true, force: true });
  await mkdir(buildDirectory, { recursive: true });

  try {
    const sourceDigest = fingerprintFiles(files);
    const archiveName = "service-package.tar.gz";
    const archivePath = join(buildDirectory, archiveName);
    const relativePath = join("artifacts", jobId, "build", archiveName);
    await createTarball(stagingDirectory, archivePath);
    const bytes = (await stat(archivePath)).size;
    const manifestPath = join(buildDirectory, "artifact-manifest.json");
    const manifest: ArtifactManifest = {
      artifactKind: "build",
      bytes,
      contentType: "application/gzip",
      createdAt: new Date().toISOString(),
      entryFile: archiveName,
      fileCount: files.length,
      jobId,
      projectId: scopedProject.id,
      projectName: scopedProject.name,
      relativePath,
      sourceDigest,
      status: "ready",
      workspaceId,
    };
    await writeJsonFile(manifestPath, manifest);
    await onLog(`Built cloud-service package artifact at ${archivePath}`);
    return {
      artifactKind: "build",
      buildDirectory,
      bytes,
      contentType: "application/gzip",
      entryFile: archivePath,
      fileCount: files.length,
      manifestPath,
      relativePath,
      sourceDigest,
    };
  } finally {
    await cleanupExecutionWorkspace(config, stagingJobId).catch(() => undefined);
  }
}

export async function createDeployArtifact(
  config: ExecutionConfig,
  workspaceId: string,
  jobId: string,
  buildDirectory: string,
  project: Project,
) {
  const resolved = getConfig(config);
  const scopedProject = requireProject(project, "Deploy artifact creation");
  const deployDirectory = join(resolved.storageRoot, "deploys", jobId);
  await rm(deployDirectory, { recursive: true, force: true });
  await mkdir(deployDirectory, { recursive: true });

  const sourceManifestPath = join(buildDirectory, "artifact-manifest.json");
  let sourceDigest = "unknown";
  let fileCount = 1;
  let contentType = "text/html";
  let entryFile = "index.html";
  try {
    const sourceManifest = JSON.parse(await readFile(sourceManifestPath, "utf8")) as Partial<ArtifactManifest>;
    sourceDigest = sourceManifest.sourceDigest ?? sourceDigest;
    fileCount = sourceManifest.fileCount ?? fileCount;
    contentType = sourceManifest.contentType ?? contentType;
    entryFile = typeof sourceManifest.entryFile === "string" && sourceManifest.entryFile.trim() ? sourceManifest.entryFile : entryFile;
  } catch {
    const fallbackIndexHtml = await readFile(join(buildDirectory, "index.html"), "utf8");
    sourceDigest = hashContent(fallbackIndexHtml);
  }

  const sourceEntryPath = join(buildDirectory, entryFile);
  const deployEntryPath = join(deployDirectory, basename(entryFile));
  await copyFile(sourceEntryPath, deployEntryPath);

  const manifestPath = join(deployDirectory, "artifact-manifest.json");
  const relativePath = join("deploys", jobId, basename(entryFile));
  const manifest: ArtifactManifest = {
    artifactKind: "deploy",
    bytes: (await stat(deployEntryPath)).size,
    contentType,
    createdAt: new Date().toISOString(),
    entryFile: basename(entryFile),
    fileCount,
    jobId,
    projectId: scopedProject.id,
    projectName: scopedProject.name,
    relativePath,
    sourceDigest,
    status: "ready",
    workspaceId,
  };
  await writeJsonFile(manifestPath, manifest);

  return {
    absolutePath: deployEntryPath,
    bytes: manifest.bytes,
    contentType,
    entryFile: basename(entryFile),
    manifestPath,
    relativePath,
  } satisfies DeployResult;
}
