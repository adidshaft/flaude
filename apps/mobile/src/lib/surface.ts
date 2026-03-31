import type { RequestError } from "./api";

export function formatDataFreshness(dataUpdatedAt: number | null | undefined, now = Date.now()) {
  if (!dataUpdatedAt || !Number.isFinite(dataUpdatedAt) || dataUpdatedAt <= 0) {
    return "Not synced yet";
  }

  const elapsedMs = Math.max(now - dataUpdatedAt, 0);
  if (elapsedMs < 15_000) {
    return "Updated just now";
  }
  if (elapsedMs < 60_000) {
    return `Updated ${Math.round(elapsedMs / 1_000)}s ago`;
  }
  if (elapsedMs < 60 * 60 * 1_000) {
    return `Updated ${Math.round(elapsedMs / 60_000)}m ago`;
  }

  return `Updated ${Math.round(elapsedMs / (60 * 60 * 1_000))}h ago`;
}

export function getRequestErrorMessage(
  error: unknown,
  fallback = "This view could not load right now.",
) {
  if (!error || typeof error !== "object") {
    return fallback;
  }

  const requestError = error as RequestError;
  const message = typeof requestError.message === "string" ? requestError.message : fallback;
  if (requestError.code === "auth_expired") {
    return "Your session expired. Sign in again to restore this view.";
  }
  if (requestError.code === "workspace_suspended") {
    return "This workspace is suspended, so live work stays blocked until an operator reactivates it.";
  }
  if (requestError.retryable) {
    return "The network or backend is unavailable right now. Retry when the connection settles.";
  }

  return message || fallback;
}

export function getRefreshStatusTone(input: {
  error?: unknown;
  hasData: boolean;
  isFetching: boolean;
}): "danger" | "neutral" | "primary" | "warning" {
  if (input.error && !input.hasData) {
    return "danger";
  }
  if (input.error && input.hasData) {
    return "warning";
  }
  if (input.isFetching && input.hasData) {
    return "primary";
  }
  return "neutral";
}

export function getRefreshStatusLabel(input: {
  error?: unknown;
  hasData: boolean;
  isFetching: boolean;
}) {
  if (input.error && !input.hasData) {
    return "Unavailable";
  }
  if (input.error && input.hasData) {
    return "Showing saved view";
  }
  if (input.isFetching && input.hasData) {
    return "Refreshing";
  }
  if (input.isFetching) {
    return "Loading";
  }

  return input.hasData ? "Synced" : "Idle";
}
