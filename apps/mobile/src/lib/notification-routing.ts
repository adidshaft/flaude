import { buildRestorableSurfaceHref, buildSurfaceHref, resolveCanonicalHref } from "./work-context";

export type NotificationRouteTarget = {
  href: string;
};

export type NotificationData = Record<string, unknown> | null | undefined;

type NotificationNavigationState = {
  at: number;
  signature: string;
};

const duplicateNotificationWindowMs = 2_000;
const sensitiveQueryParams = new Set([
  "_vercel_share",
  "accessToken",
  "refreshToken",
  "token",
  "X-Amz-Algorithm",
  "X-Amz-Credential",
  "X-Amz-Date",
  "X-Amz-Expires",
  "X-Amz-Security-Token",
  "X-Amz-Signature",
  "X-Amz-SignedHeaders",
]);

function getStringValue(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function normalizeRouteHref(href: string) {
  const canonicalHref = resolveCanonicalHref(href);
  if (!canonicalHref) {
    return null;
  }

  const url = new URL(canonicalHref, "https://flaude.local");
  const retainedEntries = [...url.searchParams.entries()].filter(
    ([key]) => !sensitiveQueryParams.has(key),
  );
  retainedEntries.sort(([left], [right]) => left.localeCompare(right));
  url.search = "";
  for (const [key, value] of retainedEntries) {
    url.searchParams.append(key, value);
  }

  return `${url.pathname}${url.search}`;
}

export function buildNotificationRouteSignature(
  data: NotificationData,
  route: NotificationRouteTarget,
) {
  return (
    [
      typeof data?.notificationId === "string" ? data.notificationId : null,
      typeof data?.path === "string" ? normalizeRouteHref(data.path) : null,
      normalizeRouteHref(route.href),
    ]
      .filter((value): value is string => Boolean(value))
      .join("::") ||
    normalizeRouteHref(route.href) ||
    route.href
  );
}

export function shouldNavigateFromNotification(input: {
  currentHref?: string | null;
  nextHref: string;
  now?: number;
  previous: NotificationNavigationState | null;
  signature: string | null;
}) {
  const nextHref = normalizeRouteHref(input.nextHref);
  const currentHref = normalizeRouteHref(input.currentHref ?? "");
  if (!nextHref || !input.signature) {
    return false;
  }

  if (currentHref === nextHref) {
    return false;
  }

  if (!input.previous) {
    return true;
  }

  return !(
    input.previous.signature === input.signature &&
    (input.now ?? Date.now()) - input.previous.at < duplicateNotificationWindowMs
  );
}

export function shouldPresentForegroundNotification(input: {
  currentHref?: string | null;
  data: NotificationData;
  now?: number;
  previous: NotificationNavigationState | null;
}) {
  const route = resolveNotificationRoute(input.data);
  if (!route) {
    return true;
  }

  const signature = buildNotificationRouteSignature(input.data, route);
  return shouldNavigateFromNotification({
    currentHref: input.currentHref,
    nextHref: route.href,
    now: input.now,
    previous: input.previous,
    signature,
  });
}

export function resolveNotificationRoute(data: NotificationData): NotificationRouteTarget | null {
  if (!data) {
    return null;
  }

  const directPath = getStringValue(data.path);
  if (directPath) {
    const href = normalizeRouteHref(directPath);
    if (!href) {
      return null;
    }
    return {
      href,
    };
  }

  const jobId =
    getStringValue(data.jobId) ??
    (getStringValue(data.entityType) === "job" ? getStringValue(data.entityId) : null);
  const projectId = getStringValue(data.projectId);
  const terminalSessionId =
    getStringValue(data.terminalSessionId) ??
    (getStringValue(data.entityType) === "terminal_session" ? getStringValue(data.entityId) : null);
  if (terminalSessionId) {
    return {
      href: buildRestorableSurfaceHref(
        "terminal",
        {
          jobId: jobId ?? undefined,
          terminalSessionId,
        },
        { projectId },
      ),
    };
  }

  if (jobId) {
    return {
      href: buildRestorableSurfaceHref("terminal", { jobId }, { projectId }),
    };
  }

  const chatSessionId =
    getStringValue(data.chatSessionId) ??
    (getStringValue(data.entityType) === "chat_session" ? getStringValue(data.entityId) : null);
  if (chatSessionId) {
    return {
      href: buildRestorableSurfaceHref("chat", { chatSessionId }, { projectId }),
    };
  }

  if (projectId) {
    return {
      href: `/project/${encodeURIComponent(projectId)}`,
    };
  }

  const entityType = getStringValue(data.entityType);
  const entityId = getStringValue(data.entityId);
  if (entityType === "job" && entityId) {
    return {
      href: buildRestorableSurfaceHref("terminal", { jobId: entityId }, { projectId }),
    };
  }

  if (entityType === "terminal_session" && entityId) {
    return {
      href: buildRestorableSurfaceHref("terminal", { terminalSessionId: entityId }, { projectId }),
    };
  }

  if (entityType === "chat_session" && entityId) {
    return {
      href: buildRestorableSurfaceHref("chat", { chatSessionId: entityId }, { projectId }),
    };
  }

  const notificationId =
    getStringValue(data.notificationId) ?? (entityType === "notification" ? entityId : null);
  if (notificationId) {
    return {
      href: `/(tabs)/inbox?notificationId=${encodeURIComponent(notificationId)}`,
    };
  }

  if (entityType === "notification" && entityId) {
    return {
      href: `/(tabs)/inbox?notificationId=${encodeURIComponent(entityId)}`,
    };
  }

  const screen = getStringValue(data.screen);
  if (screen === "usage") {
    return { href: buildSurfaceHref("usage") };
  }
  if (screen === "runs" || screen === "terminal") {
    return { href: buildSurfaceHref("terminal") };
  }
  if (screen === "chat") {
    return { href: buildSurfaceHref("chat") };
  }
  if (screen === "projects") {
    return { href: buildSurfaceHref("projects") };
  }
  if (screen === "inbox") {
    return { href: buildSurfaceHref("inbox") };
  }
  if (screen === "more") {
    return { href: buildSurfaceHref("more") };
  }

  return null;
}
