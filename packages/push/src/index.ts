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
      status: "receipt_pending";
    }
  | {
      error: string;
      requestId: string | null;
      response?: Record<string, unknown>;
      status: "failed";
    }
  | {
      reason: string;
      response?: Record<string, unknown>;
      requestId: string | null;
      status: "skipped";
    };

const expoPushUrl = "https://exp.host/--/api/v2/push/send";
const expoPushReceiptsUrl = "https://exp.host/--/api/v2/push/getReceipts";
const expoPushTokenPattern = /^(ExponentPushToken|ExpoPushToken)\[[^\]\s]+\]$/;

export type ExpoPushReceiptResult =
  | {
      requestId: string;
      response: Record<string, unknown>;
      status: "delivered";
    }
  | {
      error?: string;
      requestId: string;
      response: Record<string, unknown>;
      status: "receipt_pending";
    }
  | {
      reason: string;
      requestId: string;
      response?: Record<string, unknown>;
      status: "skipped";
    }
  | {
      error: string;
      requestId: string;
      response?: Record<string, unknown>;
      status: "failed";
    };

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
      status: "receipt_pending",
    };
  }

  if (expoError === "DeviceNotRegistered") {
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

function normalizeReceiptRequestIds(requestIds: string[]) {
  return Array.from(
    new Set(
      requestIds
        .map((requestId) => requestId.trim())
        .filter(Boolean),
    ),
  );
}

function buildReceiptResultResponse(receipt: Record<string, unknown>, batchRequestId: string | null) {
  return {
    ...(batchRequestId ? { batchRequestId } : {}),
    receipt,
  };
}

export async function fetchExpoPushReceipts(
  requestIds: string[],
  fetchImpl: FetchLike = globalThis.fetch.bind(globalThis),
): Promise<Record<string, ExpoPushReceiptResult>> {
  const normalizedRequestIds = normalizeReceiptRequestIds(requestIds);
  if (normalizedRequestIds.length === 0) {
    return {};
  }

  let response: FetchLikeResponse;
  try {
    response = await fetchImpl(expoPushReceiptsUrl, {
      body: JSON.stringify({ ids: normalizedRequestIds }),
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Expo push receipt lookup failed.";
    return Object.fromEntries(
      normalizedRequestIds.map((requestId) => [
        requestId,
        {
          error: message,
          requestId,
          response: {
            requestError: message,
          },
          status: "receipt_pending",
        } satisfies ExpoPushReceiptResult,
      ]),
    );
  }

  const batchRequestId = readHeader(response, "x-request-id") ?? readHeader(response, "expo-request-id");
  const responseBody = safeObject(await response.json().catch(() => ({})));
  const receipts = responseBody.data && typeof responseBody.data === "object" ? safeObject(responseBody.data) : {};

  if (!response.ok) {
    const message = `Expo push receipt lookup failed with status ${response.status}.`;
    return Object.fromEntries(
      normalizedRequestIds.map((requestId) => [
        requestId,
        {
          error: message,
          requestId,
          response: {
            ...(batchRequestId ? { batchRequestId } : {}),
            response: responseBody,
          },
          status: "receipt_pending",
        } satisfies ExpoPushReceiptResult,
      ]),
    );
  }

  return Object.fromEntries(
    normalizedRequestIds.map((requestId) => {
      const receiptValue = safeObject(receipts[requestId]);
      if (Object.keys(receiptValue).length === 0) {
        return [
          requestId,
          {
            requestId,
            response: buildReceiptResultResponse({}, batchRequestId),
            status: "receipt_pending",
          } satisfies ExpoPushReceiptResult,
        ];
      }

      const expoErrorValue =
        receiptValue.details && typeof receiptValue.details === "object" ? safeObject(receiptValue.details).error : null;
      const expoError = typeof expoErrorValue === "string" ? expoErrorValue : null;
      const expoMessage = typeof receiptValue.message === "string" ? receiptValue.message : null;
      const receiptResponse = buildReceiptResultResponse(receiptValue, batchRequestId);

      if (receiptValue.status === "ok") {
        return [
          requestId,
          {
            requestId,
            response: receiptResponse,
            status: "delivered",
          } satisfies ExpoPushReceiptResult,
        ];
      }

      if (expoError === "DeviceNotRegistered") {
        return [
          requestId,
          {
            reason: expoError,
            requestId,
            response: receiptResponse,
            status: "skipped",
          } satisfies ExpoPushReceiptResult,
        ];
      }

      return [
        requestId,
        {
          error: expoMessage ?? expoError ?? "Expo push receipt rejected the notification.",
          requestId,
          response: receiptResponse,
          status: "failed",
        } satisfies ExpoPushReceiptResult,
      ];
    }),
  );
}
