export type RealtimeEntityType = "chat_session" | "job" | "notification" | "terminal_session";

export type RealtimeEvent = {
  createdAt: string;
  entityId: string;
  entityType: RealtimeEntityType;
  eventType: string;
  payload: Record<string, unknown>;
  seq: number;
};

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

export function mergeRealtimeEvents(current: RealtimeEvent[], incoming: RealtimeEvent, maxEvents = 250) {
  if (current.some((event) => event.seq === incoming.seq)) {
    return current;
  }

  return [...current, incoming].sort((left, right) => left.seq - right.seq).slice(-maxEvents);
}
