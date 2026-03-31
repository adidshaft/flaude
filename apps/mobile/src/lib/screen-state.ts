import type { RequestError } from "./api";

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export type ScreenStateDescriptor = {
  detail: string;
  title: string;
  tone: Tone;
};

export function isNetworkRequestError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const requestError = error as RequestError;
  if (requestError.retryable === true && requestError.status === undefined) {
    return true;
  }

  const message = typeof requestError.message === "string" ? requestError.message.toLowerCase() : "";
  return message.includes("network") || message.includes("offline") || message.includes("fetch");
}

export function describeCollectionState(input: {
  emptyDetail: string;
  emptyTitle: string;
  error: unknown;
  errorDetail?: string;
  hasData: boolean;
  isFetching: boolean;
  isLoading: boolean;
  updatedAt?: number;
}) {
  if (input.isLoading && !input.hasData) {
    return {
      detail: "Flaude is loading the latest durable state for this screen.",
      title: "Loading",
      tone: "neutral",
    } satisfies ScreenStateDescriptor;
  }

  if (input.error && !input.hasData) {
    const networkError = isNetworkRequestError(input.error);
    return {
      detail:
        input.errorDetail ??
        (networkError
          ? "The device could not reach the control plane. Retry when the connection is back."
          : input.error instanceof Error
            ? input.error.message
            : "This screen could not load right now."),
      title: networkError ? "Offline" : "Unavailable",
      tone: networkError ? "warning" : "danger",
    } satisfies ScreenStateDescriptor;
  }

  if (!input.hasData) {
    return {
      detail: input.emptyDetail,
      title: input.emptyTitle,
      tone: "neutral",
    } satisfies ScreenStateDescriptor;
  }

  if (input.isFetching && input.updatedAt) {
    return {
      detail: "Showing the latest stored snapshot while Flaude refreshes this screen in the background.",
      title: "Refreshing",
      tone: "primary",
    } satisfies ScreenStateDescriptor;
  }

  return null;
}

export function describeLastUpdated(updatedAt?: number) {
  if (!updatedAt || updatedAt <= 0) {
    return null;
  }

  const ageMs = Date.now() - updatedAt;
  if (ageMs < 15_000) {
    return "Updated just now";
  }

  const ageSeconds = Math.round(ageMs / 1000);
  if (ageSeconds < 60) {
    return `Updated ${ageSeconds}s ago`;
  }

  const ageMinutes = Math.round(ageSeconds / 60);
  if (ageMinutes < 60) {
    return `Updated ${ageMinutes}m ago`;
  }

  const ageHours = Math.round(ageMinutes / 60);
  return `Updated ${ageHours}h ago`;
}
