export type FetchLikeResponse = {
  ok: boolean;
  status: number;
  headers?: {
    get: (name: string) => string | null;
  };
  json: () => Promise<unknown>;
  text: () => Promise<string>;
};

export type FetchLike = (
  input: string,
  init?: {
    body?: string;
    headers?: Record<string, string>;
    method?: string;
  },
) => Promise<FetchLikeResponse>;

export type ExpoPushMessage = {
  body: string;
  data?: Record<string, unknown>;
  priority?: "default" | "normal" | "high";
  title: string;
  to: string;
};

export type ExpoPushDeliveryResult =
  | {
      requestId: string | null;
      response: Record<string, unknown>;
      status: "delivered";
    }
  | {
      reason: string;
      response?: Record<string, unknown>;
      requestId: string | null;
      status: "skipped";
    }
  | {
      error: string;
      requestId: string | null;
      response?: Record<string, unknown>;
      status: "failed";
    };

const expoPushUrl = "https://exp.host/--/api/v2/push/send";
const expoPushTokenPattern = /^(ExponentPushToken|ExpoPushToken)\[[^\]\s]+\]$/;

function readHeader(response: FetchLikeResponse, name: string) {
  return response.headers?.get(name) ?? null;
}

function safeObject(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function isExpoPushToken(value: string) {
  return expoPushTokenPattern.test(value.trim());
}

export function buildExpoPushMessage(input: ExpoPushMessage) {
  return {
    body: input.body,
    data: input.data ?? {},
    priority: input.priority ?? "high",
    title: input.title,
    to: input.to,
  };
}

export async function sendExpoPushNotification(
  input: ExpoPushMessage,
  fetchImpl: FetchLike = globalThis.fetch.bind(globalThis),
): Promise<ExpoPushDeliveryResult> {
  if (!isExpoPushToken(input.to)) {
    return {
      reason: "unsupported_push_token_format",
      requestId: null,
      status: "skipped",
    };
  }

  let response: FetchLikeResponse;
  try {
    response = await fetchImpl(expoPushUrl, {
      body: JSON.stringify([buildExpoPushMessage(input)]),
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Push delivery failed.";
    return {
      error: message,
      requestId: null,
      status: "failed",
    };
  }

  const requestId = readHeader(response, "x-request-id") ?? readHeader(response, "expo-request-id");
  const responseBody = safeObject(await response.json().catch(() => ({})));
  const ticket = Array.isArray(responseBody.data) ? safeObject(responseBody.data[0]) : {};
  const expoErrorValue =
    ticket.details && typeof ticket.details === "object" ? safeObject(ticket.details).error : null;
  const expoError = typeof expoErrorValue === "string" ? expoErrorValue : null;
  const expoMessage = typeof ticket.message === "string" ? ticket.message : null;

  if (!response.ok) {
    return {
      error: expoMessage ?? `Expo push request failed with status ${response.status}.`,
      requestId,
      response: responseBody,
      status: "failed",
    };
  }

  if (ticket.status === "ok") {
    return {
      requestId: typeof ticket.id === "string" ? ticket.id : requestId,
      response: responseBody,
      status: "delivered",
    };
  }

  if (expoError === "DeviceNotRegistered" || expoError === "InvalidCredentials") {
    return {
      reason: expoError,
      requestId: typeof ticket.id === "string" ? ticket.id : requestId,
      response: responseBody,
      status: "skipped",
    };
  }

  return {
    error: expoMessage ?? expoError ?? "Expo push delivery was rejected.",
    requestId: typeof ticket.id === "string" ? ticket.id : requestId,
    response: responseBody,
    status: "failed",
  };
}
