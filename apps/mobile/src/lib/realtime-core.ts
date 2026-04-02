export type RealtimeEntityType = "chat_session" | "job" | "notification" | "terminal_session";

export type RealtimeEvent = {
  createdAt: string;
  entityId: string;
  entityType: RealtimeEntityType;
  eventType: string;
  payload: Record<string, unknown>;
  seq: number;
};

export type RealtimeError = {
  code: string;
  message: string;
  retryable: boolean;
};

export type RealtimeEnvelope =
  | {
      event: RealtimeEvent;
      type: "event";
    }
  | ({
      type: "error";
    } & RealtimeError);

export function buildRealtimeSocketUrl(apiBaseUrl: string, accessToken: string) {
  const url = new URL("/v1/realtime", apiBaseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("accessToken", accessToken);
  return url.toString();
}

export function getReconnectDelayMs(attempt: number) {
  const cappedAttempt = Math.min(Math.max(attempt, 0), 6);
  return Math.min(1_000 * 2 ** cappedAttempt, 15_000);
}

export function parseRealtimeEvent(input: unknown): RealtimeEvent | null {
  if (!input || typeof input !== "object") {
    return null;
  }

  const candidate = input as Partial<RealtimeEvent>;
  if (
    typeof candidate.createdAt !== "string" ||
    typeof candidate.entityId !== "string" ||
    typeof candidate.entityType !== "string" ||
    typeof candidate.eventType !== "string" ||
    typeof candidate.seq !== "number" ||
    !candidate.payload ||
    typeof candidate.payload !== "object"
  ) {
    return null;
  }

  if (
    candidate.entityType !== "chat_session" &&
    candidate.entityType !== "job" &&
    candidate.entityType !== "notification" &&
    candidate.entityType !== "terminal_session"
  ) {
    return null;
  }

  return {
    createdAt: candidate.createdAt,
    entityId: candidate.entityId,
    entityType: candidate.entityType,
    eventType: candidate.eventType,
    payload: candidate.payload,
    seq: candidate.seq,
  };
}

export function parseRealtimeEnvelope(input: unknown): RealtimeEnvelope | null {
  if (!input || typeof input !== "object") {
    return null;
  }

  const candidate = input as { event?: unknown; message?: unknown; retryable?: unknown; code?: unknown; type?: unknown };
  if (candidate.type === "event") {
    const event = parseRealtimeEvent(candidate.event);
    return event
      ? {
          event,
          type: "event",
        }
      : null;
  }

  if (
    candidate.type === "error" &&
    typeof candidate.code === "string" &&
    typeof candidate.message === "string"
  ) {
    return {
      code: candidate.code,
      message: candidate.message,
      retryable: candidate.retryable !== false,
      type: "error",
    };
  }

  return null;
}

export function isRealtimeAuthError(error: RealtimeError) {
  return error.code === "auth_expired" || error.code === "auth_invalid";
}

export function getRealtimeAuthRecoveryAction(error: RealtimeError, hasRefreshToken: boolean) {
  if (!isRealtimeAuthError(error)) {
    return "ignore" as const;
  }

  if (error.code === "auth_expired" && hasRefreshToken) {
    return "refresh" as const;
  }

  return "clear_session" as const;
}

export function mergeRealtimeEvents(current: RealtimeEvent[], incoming: RealtimeEvent, maxEvents = 250) {
  if (current.some((event) => event.seq === incoming.seq)) {
    return current;
  }

  return [...current, incoming].sort((left, right) => left.seq - right.seq).slice(-maxEvents);
}
