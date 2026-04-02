import type { ApiJobPayload as ContractApiJobPayload, StreamEvent as ContractStreamEvent } from "@flaude/contracts";
import { useSessionStore } from "../state/session";

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;

type RequestOptions = {
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  method?: string;
  withAuth?: boolean;
};

export type RequestError = Error & {
  code?: string;
  details?: Record<string, unknown> | null;
  retryable?: boolean;
  status?: number;
};

export type ApiJob = {
  approvalState: string;
  attemptCount: number;
  chatSessionId: string | null;
  command: string | null;
  createdAt: string;
  errorCode: string | null;
  errorMessage: string | null;
  finishedAt: string | null;
  id: string;
  lastHeartbeatAt: string | null;
  leaseExpiresAt: string | null;
  leaseOwner: string | null;
  modelId: string | null;
  payload: ContractApiJobPayload;
  projectId: string | null;
  providerId: string | null;
  requestedBy: string;
  startedAt: string | null;
  status: string;
  terminalSessionId: string | null;
  type: string;
  updatedAt: string;
  workspaceId: string;
};

export type ApiRealtimeEvent = ContractStreamEvent;

export type ApiUsageEntry = {
  actualCostCents: number;
  actualTokens: number;
  category: string;
  createdAt: string;
  estimateCostCents: number;
  estimateTokens: number;
  id: string;
  jobId: string | null;
  metadata: Record<string, unknown>;
  modelId: string | null;
  providerId: string | null;
  status: string;
  userId: string;
  workspaceId: string;
};

export type ApiUsageBreakdownRow = {
  actualCostCents: number;
  actualTokens: number;
  category: string;
  estimateCostCents: number;
  estimateTokens: number;
  pendingCount: number;
  settledCount: number;
};

export type ApiUsageReconciliation = {
  costDriftCents: number;
  pendingEntries: number;
  pendingEstimatedCostCents: number;
  pendingEstimatedTokens: number;
  settledEntries: number;
  tokenDrift: number;
};

export type ApiUsageThresholds = {
  budgetRemainingCents: number;
  budgetState: "healthy" | "warning" | "blocked";
  tokenState: "healthy" | "warning" | "blocked";
  tokensRemaining: number;
};

export type ApiBillingSummary = {
  billingStatus: "beta" | "active" | "past_due" | "restricted";
  entitlements: {
    allowBuilds: boolean;
    allowByok: boolean;
    allowCli: boolean;
    allowDeploys: boolean;
    allowManagedProviders: boolean;
    billingLane: "operator_beta" | "byok_only" | "managed_hybrid" | "enterprise";
    launchStage: "ready" | "beta" | "gated";
    planId: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
    planLabel: string;
  };
  lowCreditWarningCents: number;
  managedCreditBalanceCents: number;
  managedCreditCommittedCents: number;
  managedCreditState: "included" | "healthy" | "warning" | "blocked";
  managedCreditsRemainingCents: number;
  planNotice: string;
  upgradeChannel: "operator_admin" | "web_contact" | "not_available_in_app";
};

export type ApiUsageSummary = {
  billingStatus: "beta" | "active" | "past_due" | "restricted";
  dailyBudgetCents: number;
  dailyTokenLimit: number;
  estimatedCostCents: number;
  estimatedTokens: number;
  lowCreditWarningCents: number;
  managedCreditBalanceCents: number;
  managedCreditCommittedCents: number;
  planId: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
  settledCostCents: number;
  settledTokens: number;
  workspaceId: string;
  day: string;
} | null;

export type ApiWorkspaceSummary = {
  id: string;
  name: string;
  planId: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
  status: "active" | "suspended";
};

export type ApiAuthProviderSupport = {
  available: boolean;
  label: string;
  reason: string;
};

export type ApiAuthProviderCatalog = {
  providers: {
    apple: ApiAuthProviderSupport;
    google: ApiAuthProviderSupport;
  };
};

export type ApiActivationCheckpoint =
  | "auth.signed_in"
  | "workspace.activation_viewed"
  | "workspace.blocked_viewed"
  | "provider_setup_viewed"
  | "provider_key_saved"
  | "chat.first_started"
  | "cli.first_started"
  | "project.first_opened"
  | "support.report_opened";

export type ApiProjectSummary = {
  createdAt: string;
  id: string;
  name: string;
  previewUrl: string | null;
  type: "website" | "cloud-service" | "mobile-app";
  workspaceId: string;
};

export type ApiChatSessionSummary = {
  conversationMode: "planning" | "fast";
  createdAt: string;
  id: string;
  modelId: string;
  projectId: string | null;
  providerId: string;
  title: string;
  updatedAt: string;
  workspaceId: string;
};

export type ApiTerminalSession = {
  createdAt: string;
  currentJobId: string | null;
  id: string;
  lastCommandAt: string | null;
  projectId: string | null;
  status: "idle" | "running" | "archived";
  title: string;
  updatedAt: string;
  workspaceId: string;
};

export type ApiWorkspaceOverview = {
  chatSessions: ApiChatSessionSummary[];
  jobs: ApiJob[];
  notifications: Array<{ body: string; id: string; payload?: Record<string, unknown>; title: string }>;
  projects: ApiProjectSummary[];
  terminalSessions: ApiTerminalSession[];
  usageSummary: ApiUsageSummary;
  workspace: ApiWorkspaceSummary;
};

export type ApiAdminWorkspace = {
  activeJobCount: number;
  billing: ApiBillingSummary;
  recentBillingEvents: Array<{
    balanceAfterCents: number;
    createdAt: string;
    deltaCents: number | null;
    eventType: "credit_adjusted" | "plan_changed" | "status_changed";
    fromValue: string | null;
    id: string;
    metadata: Record<string, unknown>;
    toValue: string | null;
    userId: string;
    workspaceId: string;
  }>;
  recentJobs: ApiJob[];
  recentRiskEvents: ApiRiskEvent[];
  usageSummary: ApiUsageSummary;
  workspace: {
    billingStatus: "beta" | "active" | "past_due" | "restricted";
    createdAt: string;
    dailyBudgetCents: number;
    dailyTokenLimit: number;
    id: string;
    lowCreditWarningCents: number;
    managedCreditBalanceCents: number;
    name: string;
    planId: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
    status: "active" | "suspended";
  };
};

export type ApiRiskEvent = {
  acknowledgedAt: string | null;
  acknowledgedByUserId: string | null;
  action: string;
  createdAt: string;
  id: string;
  jobId: string | null;
  reason: string;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  resolutionNote: string | null;
  score: number;
  severity: string;
  status: string;
  userId: string | null;
  workspaceId: string;
};

export type ApiProviderKey = {
  createdAt: string;
  id: string;
  label: string;
  providerId: string;
  secretHint: string;
  updatedAt: string;
  userId: string;
  workspaceId: string;
};

export type ApiAdminRuntimePosture = {
  activation: {
    blockers: Array<{
      code:
        | "workspace_suspended"
        | "runtime_mock_mode"
        | "live_provider_path_blocked"
        | "no_live_provider_credentials";
      summary: string;
    }>;
    liveCallableProviderCount: number;
    liveReady: boolean;
    managedProviderCount: number;
    providers: Array<{
      credentialSource: "environment_managed" | "workspace_byok" | "mock" | "unavailable";
      environmentManagedAvailable: boolean;
      liveCallable: boolean;
      providerId: "openai" | "anthropic" | "gemini";
      rolloutEnabled: boolean;
      reasonCode:
        | "forced_mock_mode"
        | "workspace_key_configured_but_mock_mode"
        | "environment_key_configured_but_mock_mode"
        | "rollout_disabled"
        | "workspace_byok_ready"
        | "environment_ready"
        | "missing_credentials";
      summary: string;
      workspaceByokAvailable: boolean;
    }>;
    riskSummary: {
      blockingActions: number;
      criticalCount: number;
      highOrHigherCount: number;
      latestAt: string | null;
      windowHours: number;
    };
    warnings: Array<{
      code:
        | "direct_provider_egress"
        | "image_not_digest_pinned"
        | "recent_risk_events"
        | "workspace_byok_dependency";
      summary: string;
    }>;
    workspaceByokProviderCount: number;
  };
  artifactStore: ApiHealth["artifactStore"];
  database: ApiHealth["database"];
  execution: ApiHealth["execution"];
  liveProviderTraffic: {
    ready: boolean;
    reasonCode:
      | "mock_mode"
      | "direct_egress"
      | "private_ranges_only"
      | "cloud_nat_enabled"
      | "cloud_nat_missing";
    service: "api" | "worker";
    summary: string;
    useVpcConnector: boolean;
    vpcEgress: "private-ranges-only" | "all-traffic" | "none";
  };
  rollout: {
    apiUseVpcConnector: boolean;
    apiVpcEgress: "private-ranges-only" | "all-traffic" | "none";
    cloudNatEnabled: boolean;
    imageReferenceMode: "digest" | "tag" | "unknown";
    workerUseVpcConnector: boolean;
    workerVpcEgress: "private-ranges-only" | "all-traffic" | "none";
  };
  runtimeMode: ApiHealth["runtimeMode"];
  worker: ApiHealth["worker"];
  workspace: {
    id: string;
    status: "active" | "suspended";
  };
};

export type ApiProviderReadiness = {
  available: boolean;
  configured: boolean;
  credentialSource: "environment_managed" | "workspace_byok" | "mock" | "unavailable";
  environmentManagedAvailable: boolean;
  liveCallable: boolean;
  providerId: "mock" | "openai" | "anthropic" | "gemini";
  rolloutEnabled: boolean;
  reasonCode:
    | "mock_provider"
    | "forced_mock_mode"
    | "workspace_key_configured_but_mock_mode"
    | "environment_key_configured_but_mock_mode"
    | "rollout_disabled"
    | "workspace_byok_ready"
    | "environment_ready"
    | "missing_credentials";
  requestPath: "disabled" | "mock" | "live";
  runtimeMode: "mock" | "live";
  summary: string;
  workspaceByokAvailable: boolean;
};

export type ApiProviderCatalogEntry = {
  byokSupported: boolean;
  capabilities: {
    imagesIn: boolean;
    imagesOut: boolean;
    maxInputTokens: number;
    maxOutputTokens: number;
    streaming: boolean;
    structuredOutput: boolean;
    toolUse: "native" | "simulated" | "none";
  };
  costTier: "low" | "medium" | "high";
  credentialSource: ApiProviderReadiness["credentialSource"];
  label: string;
  modelId: string;
  platformManagedSupported: boolean;
  providerId: ApiProviderReadiness["providerId"];
  readiness: ApiProviderReadiness;
  status: "enabled" | "beta" | "disabled";
};

export type ApiProviderCatalog = {
  providers: ApiProviderCatalogEntry[];
  runtimeMode: "mock" | "live";
};

export type ApiNotificationDeliveryAttempt = {
  deliveryId: string;
  deviceId: string;
  errorMessage: string | null;
  finishedAt: string | null;
  id: string;
  notificationId: string;
  outcome: "started" | "receipt_pending" | "delivered" | "skipped" | "failed";
  provider: "expo" | "unsupported";
  requestId: string | null;
  response: Record<string, unknown>;
  startedAt: string;
  userId: string;
  workspaceId: string;
};

export type ApiNotificationDelivery = {
  attempts: ApiNotificationDeliveryAttempt[];
  delivery: {
    attemptCount: number;
    createdAt: string;
    deliveredAt: string | null;
    deviceId: string;
    id: string;
    lastAttemptAt: string | null;
    lastError: string | null;
    lastResponse: Record<string, unknown>;
    notificationId: string;
    skippedAt: string | null;
    status: "pending" | "processing" | "receipt_pending" | "delivered" | "skipped" | "failed";
    updatedAt: string;
    userId: string;
    workspaceId: string;
  };
  device: {
    appVersion: string | null;
    createdAt: string;
    deviceId: string;
    id: string;
    lastSeenAt: string;
    locale: string | null;
    platform: "ios" | "android" | "web";
    pushTokenHint: string;
    revokedAt: string | null;
    updatedAt: string;
    userId: string;
    workspaceId: string | null;
  };
  notification: {
    body: string;
    createdAt: string;
    entityId: string;
    entityType: "job" | "workspace" | "chat_session";
    id: string;
    kind: "job" | "usage" | "policy" | "security";
    payload: Record<string, unknown>;
    readAt: string | null;
    title: string;
    userId: string;
    workspaceId: string;
  };
};

export type ApiNotificationDeliveryHistory = {
  currentDeviceDeliveries: ApiNotificationDelivery[];
  workspaceDeliveries: ApiNotificationDelivery[];
};

export type ApiHealth = {
  artifactStore: "local" | "gcs";
  database: {
    connectivityMode: "local" | "connector" | "private_ip";
    driver: "pglite" | "postgres";
    remote: boolean;
  };
  execution: {
    adapterKind: "local_process" | "managed_vendor";
    allowlistEgressSupported: boolean;
    executorKind: "local_process" | "managed_vendor";
    postSpawnInputSupported: boolean;
    ptySupported: boolean;
    remoteServiceConfigured: boolean;
  };
  notifications: {
    receiptTracking: boolean;
  };
  ok: boolean;
  runtimeMode: "mock" | "live";
  worker: "embedded" | "external";
};

let refreshInFlight: Promise<void> | null = null;

function buildHeaders(options: RequestOptions) {
  const state = useSessionStore.getState();
  const headers: Record<string, string> = {
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined && !("Content-Type" in headers)) {
    headers["Content-Type"] = "application/json";
  }
  if (options.withAuth !== false && state.accessToken) {
    headers.Authorization = `Bearer ${state.accessToken}`;
  }
  return headers;
}

function buildUrl(path: string) {
  const base = useSessionStore.getState().apiBaseUrl.replace(/\/$/, "");
  return `${base}${path}`;
}

function extractArtifactId(relativePath: string) {
  const match = relativePath.match(/\/v1\/artifacts\/([^/]+)\/content(?:$|\?)/);
  return match?.[1] ?? null;
}

async function refreshSession() {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const state = useSessionStore.getState();
      if (!state.refreshToken) {
        await state.clearSession("Session expired. Sign in again to keep working.");
        const error = new Error("Session refresh is unavailable.") as RequestError;
        error.code = "auth_expired";
        error.status = 401;
        throw error;
      }

      const response = await fetch(buildUrl("/v1/auth/refresh"), {
        body: JSON.stringify({
          deviceId: state.deviceId,
          refreshToken: state.refreshToken,
        }),
        headers: {
          "Content-Type": "application/json",
        },
        method: "POST",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        if (response.status === 401 || response.status === 403) {
          await state.clearSession(payload?.error?.message ?? "Session expired. Sign in again to keep working.");
        }

        const error = new Error(
          payload?.error?.message ?? `Session refresh failed with ${response.status}.`,
        ) as RequestError;
        error.code = response.status === 401 || response.status === 403 ? "auth_expired" : undefined;
        error.status = response.status;
        error.retryable = response.status >= 500;
        throw error;
      }

      const tokens = (await response.json()) as {
        accessToken: string;
        refreshToken: string;
        sessionId: string;
      };
      await state.setSession(tokens, {});
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function request<T>(path: string, options: RequestOptions = {}, allowRefresh = true): Promise<T> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path), {
      body: options.body ? JSON.stringify(options.body) : undefined,
      headers: buildHeaders(options),
      method: options.method ?? "GET",
    });
  } catch (error) {
    if (IS_DEV && path.startsWith("/v1/auth/")) {
      console.debug("[api] auth request failed before response", { path });
    }
    const requestError = error instanceof Error ? error : new Error("Network request failed.");
    (requestError as RequestError).code = "network_unavailable";
    (requestError as RequestError).retryable = true;
    throw requestError;
  }

  if (response.status === 401 && allowRefresh && options.withAuth !== false) {
    await refreshSession();
    return request<T>(path, options, false);
  }

  const payload = (await response.json().catch(() => null)) as T | null;
  const errorPayload = payload as { error?: { code?: string; details?: Record<string, unknown>; message?: string } } | null;

  if (response.status === 401 && options.withAuth !== false) {
    await useSessionStore
      .getState()
      .clearSession(errorPayload?.error?.message ?? "Session expired. Sign in again to keep working.");
  }

  if (!response.ok) {
    if (IS_DEV && path.startsWith("/v1/auth/")) {
      console.debug("[api] auth request returned non-ok", { path, status: response.status });
    }
    const error = new Error(errorPayload?.error?.message ?? `Request failed with ${response.status}`) as RequestError;
    error.code = errorPayload?.error?.code;
    error.details = errorPayload?.error?.details ?? null;
    error.retryable = response.status >= 500 || response.status === 429;
    error.status = response.status;

    if (response.status === 401 && error.code === "auth_expired") {
      error.message = "Your session expired on this device. Sign in again to keep working.";
    }
    throw error;
  }

  return payload as T;
}

export const api = {
  build: (workspaceId: string, projectId: string, idempotencyKey: string) =>
    request<{ job: ApiJob }>("/v1/builds", {
      body: { projectId, workspaceId },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  createChatSession: (
    workspaceId: string,
    input: {
      conversationMode?: "planning" | "fast";
      modelId: string;
      projectId?: string | null;
      providerId: string;
      title: string;
    },
  ) =>
    request<{
      chatSession: {
        conversationMode: "planning" | "fast";
        id: string;
        modelId: string;
        projectId: string | null;
        providerId: string;
        title: string;
      };
    }>("/v1/chat/sessions", {
      body: { ...input, workspaceId },
      method: "POST",
    }),
  updateChatSession: (
    chatSessionId: string,
    input: {
      conversationMode?: "planning" | "fast";
      modelId?: string;
      providerId?: string;
    },
  ) =>
    request<{
      chatSession: {
        conversationMode: "planning" | "fast";
        id: string;
        modelId: string;
        projectId: string | null;
        providerId: string;
        title: string;
      };
    }>(`/v1/chat/sessions/${chatSessionId}`, {
      body: input,
      method: "PATCH",
    }),
  createProject: (
    workspaceId: string,
    input: { name: string; type: "website" | "cloud-service" | "mobile-app" },
  ) =>
    request<{ project: { id: string } }>("/v1/projects", {
      body: { ...input, workspaceId },
      method: "POST",
    }),
  deploy: (workspaceId: string, projectId: string, idempotencyKey: string) =>
    request<{ job: ApiJob }>("/v1/deploys", {
      body: { projectId, workspaceId },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  fetchArtifactAccessUrl: async (artifactId: string) => {
    const response = await request<{ expiresAt: string; previewToken: string }>(`/v1/artifacts/${artifactId}/access`, {
      method: "POST",
    });

    return {
      expiresAt: response.expiresAt,
      url: `${buildUrl(`/v1/artifacts/${artifactId}/content`)}?previewToken=${encodeURIComponent(response.previewToken)}`,
    };
  },
  fetchArtifactPreviewUrl: async (relativePath: string) => {
    const artifactId = extractArtifactId(relativePath);
    if (!artifactId) {
      throw new Error("Preview artifact is unavailable.");
    }

    return api.fetchArtifactAccessUrl(artifactId);
  },
  fetchChatSession: (chatSessionId: string) =>
    request<{
      chatSession: {
        conversationMode: "planning" | "fast";
        id: string;
        modelId: string;
        projectId: string | null;
        providerId: string;
        title: string;
      };
      messages: Array<{ content: string; createdAt: string; id: string; role: string }>;
    }>(`/v1/chat/sessions/${chatSessionId}`),
  fetchHealth: () =>
    request<ApiHealth>("/health", {
      withAuth: false,
    }),
  fetchMe: () =>
    request<{
      currentWorkspaceId: string | null;
      session: {
        deviceId: string;
        expiresAt: string;
        sessionId: string;
        stepUpUntil: string | null;
      };
      user: { email: string; id: string; name: string; role: string };
      workspaces: ApiWorkspaceSummary[];
    }>("/v1/me"),
  fetchNotificationDeliveries: (workspaceId: string, limit = 20) =>
    request<ApiNotificationDeliveryHistory>(
      `/v1/notification-deliveries?workspaceId=${encodeURIComponent(workspaceId)}&limit=${encodeURIComponent(String(limit))}`,
    ),
  fetchNotifications: (workspaceId: string | null) =>
    request<{
      notifications: Array<{
        body: string;
        createdAt: string;
        entityId: string;
        entityType: string;
        id: string;
        kind: string;
        payload: Record<string, unknown>;
        readAt: string | null;
        title: string;
      }>;
    }>(`/v1/notifications${workspaceId ? `?workspaceId=${workspaceId}` : ""}`),
  fetchJob: (jobId: string) =>
    request<{
      job: ApiJob;
    }>(`/v1/jobs/${jobId}`),
  fetchJobEvents: (jobId: string, cursor?: number) =>
    request<{
      events: ApiRealtimeEvent[];
      job: ApiJob;
    }>(`/v1/jobs/${jobId}/events${typeof cursor === "number" ? `?cursor=${cursor}` : ""}`),
  fetchJobs: (workspaceId: string, options?: { limit?: number; status?: string }) => {
    const params = new URLSearchParams({ workspaceId });
    if (options?.status) {
      params.set("status", options.status);
    }
    if (typeof options?.limit === "number") {
      params.set("limit", String(options.limit));
    }
    return request<{
      jobs: ApiJob[];
    }>(`/v1/jobs?${params.toString()}`);
  },
  fetchTerminalSession: (terminalSessionId: string) =>
    request<{
      currentJob: ApiJob | null;
      jobs: ApiJob[];
      terminalSession: ApiTerminalSession;
    }>(`/v1/terminal/sessions/${terminalSessionId}`),
  fetchTerminalSessionEvents: (terminalSessionId: string, cursor?: number) =>
    request<{
      currentJob: ApiJob | null;
      events: ApiRealtimeEvent[];
      jobs: ApiJob[];
      terminalSession: ApiTerminalSession;
    }>(
      `/v1/terminal/sessions/${terminalSessionId}/events${typeof cursor === "number" ? `?cursor=${cursor}` : ""}`,
    ),
  fetchTerminalSessions: (
    workspaceId: string,
    options?: { includeArchived?: boolean; limit?: number },
  ) => {
    const params = new URLSearchParams({ workspaceId });
    if (options?.includeArchived) {
      params.set("includeArchived", "true");
    }
    if (typeof options?.limit === "number") {
      params.set("limit", String(options.limit));
    }
    return request<{
      terminalSessions: ApiTerminalSession[];
    }>(`/v1/terminal/sessions?${params.toString()}`);
  },
  fetchNotificationDevices: () =>
    request<{
      devices: Array<{
        appVersion: string | null;
        deviceId: string;
        id: string;
        locale: string | null;
        platform: string;
        pushTokenHint: string;
        revokedAt: string | null;
        updatedAt: string;
        workspaceId: string | null;
      }>;
    }>("/v1/devices/notifications"),
  fetchOverview: (workspaceId: string) =>
    request<ApiWorkspaceOverview>(`/v1/workspaces/${workspaceId}/overview`),
  fetchAdminWorkspace: (workspaceId: string) =>
    request<ApiAdminWorkspace>(`/v1/admin/workspaces/${workspaceId}`),
  fetchAdminRuntimePosture: (workspaceId: string) =>
    request<ApiAdminRuntimePosture>(`/v1/admin/workspaces/${workspaceId}/runtime-posture`),
  fetchAuthProviders: () =>
    request<ApiAuthProviderCatalog>("/v1/auth/providers", {
      withAuth: false,
    }),
  fetchProject: (projectId: string) =>
    request<{
      artifacts: Array<{
        contentType: string;
        createdAt: string;
        id: string;
        kind: string;
        metadata: Record<string, unknown>;
        path: string;
        sizeBytes: number;
      }>;
      files: Array<{ id: string; path: string; updatedAt: string }>;
      project: {
        id: string;
        name: string;
        previewUrl: string | null;
        type: "website" | "cloud-service" | "mobile-app";
        workspaceId: string;
      };
    }>(`/v1/projects/${projectId}`),
  fetchProjectFile: (projectId: string, path: string) =>
    request<{
      file: { content: string; id: string; path: string; updatedAt: string };
    }>(`/v1/projects/${projectId}/files/content?path=${encodeURIComponent(path)}`),
  fetchProviderCatalog: (workspaceId?: string | null) =>
    request<ApiProviderCatalog>(`/v1/catalog/providers${workspaceId ? `?workspaceId=${workspaceId}` : ""}`),
  fetchProviderKeys: (workspaceId: string) =>
    request<{
      providerKeys: ApiProviderKey[];
    }>(`/v1/provider-keys?workspaceId=${workspaceId}`),
  fetchRiskEvents: (
    workspaceId: string,
    limit = 25,
    status: "acknowledged" | "active" | "all" | "open" | "resolved" = "all",
  ) =>
    request<{
      riskEvents: ApiRiskEvent[];
    }>(`/v1/admin/risk-events?workspaceId=${workspaceId}&limit=${limit}&status=${status}`),
  fetchUsage: (workspaceId: string) =>
    request<{
      billing: ApiBillingSummary;
      breakdown: ApiUsageBreakdownRow[];
      entries: ApiUsageEntry[];
      reconciliation: ApiUsageReconciliation;
      summary: ApiUsageSummary;
      thresholds: ApiUsageThresholds;
    }>(`/v1/usage/live?workspaceId=${workspaceId}`),
  login: (input: { deviceId: string; email: string; password: string }) =>
    request<{
      currentWorkspaceId: string | null;
      tokens: { accessToken: string; refreshToken: string; sessionId: string };
      user: { email: string; id: string; name: string; role: string };
      workspaces: ApiWorkspaceSummary[];
    }>("/v1/auth/login", {
      body: input,
      method: "POST",
      withAuth: false,
    }),
  loginWithApple: (input: { deviceId: string; displayName?: string | null; identityToken: string; nonce?: string | null }) =>
    request<{
      currentWorkspaceId: string | null;
      tokens: { accessToken: string; refreshToken: string; sessionId: string };
      user: { email: string; id: string; name: string; role: string };
      workspaces: ApiWorkspaceSummary[];
    }>("/v1/auth/apple", {
      body: input,
      method: "POST",
      withAuth: false,
    }),
  loginWithGoogle: (input: { deviceId: string; displayName?: string | null; identityToken: string; nonce?: string | null }) =>
    request<{
      currentWorkspaceId: string | null;
      tokens: { accessToken: string; refreshToken: string; sessionId: string };
      user: { email: string; id: string; name: string; role: string };
      workspaces: ApiWorkspaceSummary[];
    }>("/v1/auth/google", {
      body: input,
      method: "POST",
      withAuth: false,
    }),
  logout: () =>
    request<{ ok: boolean }>("/v1/auth/logout", {
      method: "POST",
    }),
  deleteAccount: () =>
    request<{ ok: boolean }>("/v1/account", {
      method: "DELETE",
    }),
  markNotificationRead: (notificationId: string) =>
    request<{ ok: boolean }>(`/v1/notifications/${notificationId}/read`, {
      method: "POST",
    }),
  register: (input: { deviceId: string; email: string; name: string; password: string }) =>
    request<{
      currentWorkspaceId: string | null;
      tokens: { accessToken: string; refreshToken: string; sessionId: string };
      user: { email: string; id: string; name: string; role: string };
      workspaces: ApiWorkspaceSummary[];
    }>("/v1/auth/register", {
      body: input,
      method: "POST",
      withAuth: false,
    }),
  registerNotificationDevice: (input: {
    appVersion?: string | null;
    locale?: string | null;
    platform: "ios" | "android" | "web";
    pushToken: string;
    workspaceId?: string | null;
  }) =>
    request<{
      device: {
        deviceId: string;
        id: string;
        platform: string;
        pushTokenHint: string;
        workspaceId: string | null;
      };
    }>("/v1/devices/notifications", {
      body: input,
      method: "POST",
    }),
  revokeCurrentNotificationDevice: () =>
    request<{ ok: boolean }>("/v1/devices/notifications/current", {
      method: "DELETE",
    }),
  acknowledgeRiskEvent: (riskEventId: string, input: { resolutionNote?: string } = {}) =>
    request<{ riskEvent: ApiRiskEvent }>(`/v1/admin/risk-events/${riskEventId}/acknowledge`, {
      body: input,
      method: "POST",
    }),
  resolveRiskEvent: (riskEventId: string, input: { resolutionNote?: string } = {}) =>
    request<{ riskEvent: ApiRiskEvent }>(`/v1/admin/risk-events/${riskEventId}/resolve`, {
      body: input,
      method: "POST",
    }),
  cancelJob: (jobId: string) =>
    request<{ job: ApiJob }>(`/v1/jobs/${jobId}/cancel`, {
      method: "POST",
    }),
  sendJobInput: (
    jobId: string,
    input: { appendNewline?: boolean; input: string },
    idempotencyKey: string,
  ) =>
    request<{ accepted: boolean; job: ApiJob | null; terminalInput: { mode: "line"; pty: false } }>(
      `/v1/jobs/${jobId}/input`,
      {
        body: {
          appendNewline: input.appendNewline ?? true,
          input: input.input,
        },
        headers: { "Idempotency-Key": idempotencyKey },
        method: "POST",
      },
    ),
  archiveTerminalSession: (terminalSessionId: string) =>
    request<{ terminalSession: ApiTerminalSession }>(`/v1/terminal/sessions/${terminalSessionId}/archive`, {
      method: "POST",
    }),
  trackActivationCheckpoint: (
    workspaceId: string,
    input: { checkpoint: ApiActivationCheckpoint; detail?: string; surface?: string },
  ) =>
    request<{ ok: boolean }>(`/v1/workspaces/${workspaceId}/activation-events`, {
      body: input,
      method: "POST",
    }),
  createTerminalSession: (
    workspaceId: string,
    input: { projectId?: string | null; title?: string | null },
    idempotencyKey: string,
  ) =>
    request<{ terminalSession: ApiTerminalSession }>("/v1/terminal/sessions", {
      body: {
        projectId: input.projectId ?? undefined,
        title: input.title ?? undefined,
        workspaceId,
      },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  runCommand: (workspaceId: string, projectId: string, command: string, idempotencyKey: string) =>
    request<{ job: ApiJob }>("/v1/runs", {
      body: { command, projectId, workspaceId },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  sendTerminalCommand: (
    terminalSessionId: string,
    input: { command: string; projectId?: string | null },
    idempotencyKey: string,
  ) =>
    request<{ job: ApiJob; terminalSession: ApiTerminalSession }>(
      `/v1/terminal/sessions/${terminalSessionId}/commands`,
      {
        body: {
          command: input.command,
          projectId: input.projectId ?? undefined,
        },
        headers: { "Idempotency-Key": idempotencyKey },
        method: "POST",
      },
    ),
  saveFile: (projectId: string, path: string, content: string) =>
    request<{ file: { id: string } }>(`/v1/projects/${projectId}/files`, {
      body: { content, path },
      method: "POST",
    }),
  saveProviderKey: (
    workspaceId: string,
    input: { label: string; providerId: string; secret: string },
  ) =>
    request<{ providerKey: { id: string } | null }>("/v1/provider-keys", {
      body: { ...input, workspaceId },
      method: "POST",
    }),
  revokeProviderKey: (providerKeyId: string) =>
    request<{
      providerKey: {
        id: string;
        label: string;
        providerId: string;
        workspaceId: string;
      };
    }>(`/v1/provider-keys/${providerKeyId}`, {
      method: "DELETE",
    }),
  sendChatMessage: (chatSessionId: string, content: string, idempotencyKey: string) =>
    request<{ job: ApiJob }>(`/v1/chat/sessions/${chatSessionId}/messages`, {
      body: { content },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  stepUp: (password: string) =>
    request<{ ok: boolean; stepUpUntil: string }>("/v1/auth/step-up", {
      body: { password },
      method: "POST",
    }),
  updateTerminalSession: (
    terminalSessionId: string,
    input: { projectId?: string | null; title?: string | null },
  ) =>
    request<{ terminalSession: ApiTerminalSession }>(`/v1/terminal/sessions/${terminalSessionId}`, {
      body: {
        projectId: input.projectId ?? undefined,
        title: input.title ?? undefined,
      },
      method: "PATCH",
    }),
  suspendWorkspace: (workspaceId: string) =>
    request<{ ok: boolean }>(`/v1/admin/workspaces/${workspaceId}/suspend`, {
      method: "POST",
    }),
  updateWorkspaceControls: (
    workspaceId: string,
    input: {
      billingStatus?: "beta" | "active" | "past_due" | "restricted";
      dailyBudgetCents?: number;
      dailyTokenLimit?: number;
      lowCreditWarningCents?: number;
      managedCreditBalanceCents?: number;
      managedCreditDeltaCents?: number;
      planId?: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
      status?: "active" | "suspended";
    },
  ) =>
    request<{
      billing: ApiBillingSummary;
      workspace: ApiAdminWorkspace["workspace"];
    }>(`/v1/admin/workspaces/${workspaceId}`, {
      body: input,
      method: "PATCH",
    }),
};

export function createNonce(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
