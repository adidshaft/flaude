import type { RequestError } from "./api";

export type SurfaceErrorSummary = {
  detail: string;
  retryable: boolean;
  title: string;
  tone: "danger" | "warning";
};

export type FreshnessState = {
  detail: string;
  label: string;
  tone: "neutral" | "primary" | "warning";
};

function asRequestError(error: unknown) {
  return error as RequestError | undefined;
}

export function getSurfaceErrorSummary(error: unknown): SurfaceErrorSummary {
  const requestError = asRequestError(error);
  const status = requestError?.status ?? 0;

  if (requestError?.code === "auth_expired" || requestError?.code === "auth_invalid") {
    return {
      detail: "Sign in again before Flaude can reload this workspace.",
      retryable: false,
      title: "Session expired",
      tone: "danger",
    };
  }

  if (requestError?.code === "step_up_required") {
    return {
      detail: "Unlock sensitive actions from More, then retry from this screen.",
      retryable: true,
      title: "Step-up required",
      tone: "warning",
    };
  }

  if (requestError?.code === "workspace_suspended") {
    return {
      detail: "This workspace is suspended, so Flaude is showing the last safe state only.",
      retryable: false,
      title: "Workspace suspended",
      tone: "danger",
    };
  }

  if (requestError?.code === "network_unavailable" || requestError?.retryable) {
    return {
      detail: "Connection looks unstable. Retry when the device is back on a healthy network.",
      retryable: true,
      title: "Connection issue",
      tone: "warning",
    };
  }

  if (status >= 500) {
    return {
      detail: "The control plane did not return a healthy response. Retry, then escalate if it keeps failing.",
      retryable: true,
      title: "Service unavailable",
      tone: "danger",
    };
  }

  return {
    detail: requestError?.message ?? "This surface could not load right now.",
    retryable: false,
    title: "Could not load this surface",
    tone: "danger",
  };
}

export function getFreshnessState(
  updatedAt: number | undefined,
  options: { now?: number; staleAfterMs?: number; warningAfterMs?: number } = {},
): FreshnessState {
  if (!updatedAt) {
    return {
      detail: "Waiting for the first durable snapshot.",
      label: "checking",
      tone: "neutral",
    };
  }

  const now = options.now ?? Date.now();
  const staleAfterMs = options.staleAfterMs ?? 45_000;
  const warningAfterMs = options.warningAfterMs ?? 120_000;
  const ageMs = Math.max(0, now - updatedAt);

  if (ageMs >= warningAfterMs) {
    return {
      detail: "This screen is leaning on an older snapshot. Refresh before you act on it.",
      label: "stale",
      tone: "warning",
    };
  }

  if (ageMs >= staleAfterMs) {
    return {
      detail: "The last snapshot is still usable, but it may be behind background work.",
      label: "aging",
      tone: "primary",
    };
  }

  return {
    detail: "This snapshot is recent enough to use as current working truth.",
    label: "fresh",
    tone: "neutral",
  };
}
