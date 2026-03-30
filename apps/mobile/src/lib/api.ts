import { useSessionStore } from "../state/session";

type RequestOptions = {
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  method?: string;
  withAuth?: boolean;
};

type RequestError = Error & {
  retryable?: boolean;
  status?: number;
};

let refreshInFlight: Promise<void> | null = null;

function buildHeaders(options: RequestOptions) {
  const state = useSessionStore.getState();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers ?? {}),
  };
  if (options.withAuth !== false && state.accessToken) {
    headers.Authorization = `Bearer ${state.accessToken}`;
  }
  return headers;
}

function buildUrl(path: string) {
  const base = useSessionStore.getState().apiBaseUrl.replace(/\/$/, "");
  return `${base}${path}`;
}

async function refreshSession() {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const state = useSessionStore.getState();
      if (!state.refreshToken) {
        throw new Error("Session refresh is unavailable.");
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
        if (response.status === 401 || response.status === 403) {
          await state.clearSession();
        }

        const error = new Error(`Session refresh failed with ${response.status}.`) as RequestError;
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
    const requestError = error instanceof Error ? error : new Error("Network request failed.");
    (requestError as RequestError).retryable = true;
    throw requestError;
  }

  if (response.status === 401 && allowRefresh && options.withAuth !== false) {
    await refreshSession();
    return request<T>(path, options, false);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    throw new Error(payload?.error?.message ?? `Request failed with ${response.status}`);
  }

  return (await response.json()) as T;
}

export const api = {
  build: (workspaceId: string, projectId: string, idempotencyKey: string) =>
    request<{ job: unknown }>("/v1/builds", {
      body: { projectId, workspaceId },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  createChatSession: (
    workspaceId: string,
    input: { modelId: string; projectId?: string | null; providerId: string; title: string },
  ) =>
    request<{ chatSession: { id: string } }>("/v1/chat/sessions", {
      body: { ...input, workspaceId },
      method: "POST",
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
    request<{ job: unknown }>("/v1/deploys", {
      body: { projectId, workspaceId },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  fetchChatSession: (chatSessionId: string) =>
    request<{
      chatSession: { id: string; modelId: string; providerId: string; title: string };
      messages: Array<{ content: string; createdAt: string; id: string; role: string }>;
    }>(`/v1/chat/sessions/${chatSessionId}`),
  fetchMe: () =>
    request<{
      currentWorkspaceId: string | null;
      user: { email: string; id: string; name: string; role: string };
      workspaces: Array<{ id: string; name: string; status: string }>;
    }>("/v1/me"),
  fetchNotifications: (workspaceId: string | null) =>
    request<{
      notifications: Array<{
        body: string;
        createdAt: string;
        entityId: string;
        entityType: string;
        id: string;
        kind: string;
        readAt: string | null;
        title: string;
      }>;
    }>(`/v1/notifications${workspaceId ? `?workspaceId=${workspaceId}` : ""}`),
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
    request<{
      chatSessions: Array<{ id: string; title: string; updatedAt: string }>;
      jobs: Array<{ command: string | null; createdAt: string; id: string; status: string; type: string }>;
      notifications: Array<{ body: string; id: string; title: string }>;
      projects: Array<{ id: string; name: string; previewUrl: string | null; type: string }>;
      usageSummary: {
        dailyBudgetCents: number;
        estimatedCostCents: number;
        settledTokens: number;
        settledCostCents: number;
        dailyTokenLimit: number;
      } | null;
      workspace: { id: string; name: string; status: string };
    }>(`/v1/workspaces/${workspaceId}/overview`),
  fetchProject: (projectId: string) =>
    request<{
      artifacts: Array<{ id: string; kind: string }>;
      files: Array<{ content: string; id: string; path: string }>;
      project: { id: string; name: string; previewUrl: string | null; workspaceId: string };
    }>(`/v1/projects/${projectId}`),
  fetchProviderCatalog: (workspaceId?: string | null) =>
    request<{
      providers: Array<{
        credentialSource?: string;
        label: string;
        modelId: string;
        providerId: string;
        status: string;
      }>;
    }>(`/v1/catalog/providers${workspaceId ? `?workspaceId=${workspaceId}` : ""}`),
  fetchProviderKeys: (workspaceId: string) =>
    request<{
      providerKeys: Array<{ id: string; label: string; providerId: string; secretHint: string }>;
    }>(`/v1/provider-keys?workspaceId=${workspaceId}`),
  fetchRiskEvents: (workspaceId: string) =>
    request<{
      riskEvents: Array<{ action: string; createdAt: string; id: string; reason: string; severity: string }>;
    }>(`/v1/admin/risk-events?workspaceId=${workspaceId}`),
  fetchUsage: (workspaceId: string) =>
    request<{
      entries: Array<{
        actualCostCents: number;
        category: string;
        createdAt: string;
        id: string;
        providerId: string | null;
        status: string;
      }>;
      summary: {
        dailyBudgetCents: number;
        dailyTokenLimit: number;
        estimatedCostCents: number;
        estimatedTokens: number;
        settledCostCents: number;
        settledTokens: number;
      } | null;
    }>(`/v1/usage/live?workspaceId=${workspaceId}`),
  login: (input: { deviceId: string; email: string; password: string }) =>
    request<{
      currentWorkspaceId: string | null;
      tokens: { accessToken: string; refreshToken: string; sessionId: string };
      user: { email: string; id: string; name: string; role: string };
      workspaces: Array<{ id: string; name: string; status: string }>;
    }>("/v1/auth/login", {
      body: input,
      method: "POST",
      withAuth: false,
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
      workspaces: Array<{ id: string; name: string; status: string }>;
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
  runCommand: (workspaceId: string, projectId: string, command: string, idempotencyKey: string) =>
    request<{ job: { id: string } }>("/v1/runs", {
      body: { command, projectId, workspaceId },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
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
  sendChatMessage: (chatSessionId: string, content: string, idempotencyKey: string) =>
    request<{ job: { id: string } }>(`/v1/chat/sessions/${chatSessionId}/messages`, {
      body: { content },
      headers: { "Idempotency-Key": idempotencyKey },
      method: "POST",
    }),
  stepUp: (password: string) =>
    request<{ ok: boolean; stepUpUntil: string }>("/v1/auth/step-up", {
      body: { password },
      method: "POST",
    }),
  suspendWorkspace: (workspaceId: string) =>
    request<{ ok: boolean }>(`/v1/admin/workspaces/${workspaceId}/suspend`, {
      method: "POST",
    }),
};

export function createNonce(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildArtifactUrl(relativePath: string) {
  const state = useSessionStore.getState();
  if (!state.accessToken) {
    return null;
  }
  return `${buildUrl(relativePath)}?accessToken=${encodeURIComponent(state.accessToken)}`;
}
