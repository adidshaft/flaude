export type NotificationRouteTarget = {
  href: string;
};

export type NotificationData = Record<string, unknown> | null | undefined;

function getStringValue(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function resolveNotificationRoute(data: NotificationData): NotificationRouteTarget | null {
  if (!data) {
    return null;
  }

  const directPath = getStringValue(data.path);
  if (directPath) {
    return {
      href: directPath.startsWith("/") ? directPath : `/${directPath}`,
    };
  }

  const jobId =
    getStringValue(data.jobId) ??
    (getStringValue(data.entityType) === "job" ? getStringValue(data.entityId) : null);
  if (jobId) {
    return {
      href: `/(tabs)/runs?jobId=${encodeURIComponent(jobId)}`,
    };
  }

  const chatSessionId =
    getStringValue(data.chatSessionId) ??
    (getStringValue(data.entityType) === "chat_session" ? getStringValue(data.entityId) : null);
  if (chatSessionId) {
    return {
      href: `/(tabs)/chat?chatSessionId=${encodeURIComponent(chatSessionId)}`,
    };
  }

  const projectId = getStringValue(data.projectId);
  if (projectId) {
    return {
      href: `/project/${encodeURIComponent(projectId)}`,
    };
  }

  const entityType = getStringValue(data.entityType);
  const entityId = getStringValue(data.entityId);
  if (entityType === "job" && entityId) {
    return {
      href: `/(tabs)/runs?jobId=${encodeURIComponent(entityId)}`,
    };
  }

  if (entityType === "chat_session" && entityId) {
    return {
      href: `/(tabs)/chat?chatSessionId=${encodeURIComponent(entityId)}`,
    };
  }

  const notificationId = getStringValue(data.notificationId) ?? (entityType === "notification" ? entityId : null);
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
    return { href: "/(tabs)/usage" };
  }
  if (screen === "runs") {
    return { href: "/(tabs)/runs" };
  }
  if (screen === "chat") {
    return { href: "/(tabs)/chat" };
  }
  if (screen === "inbox") {
    return { href: "/(tabs)/inbox" };
  }
  if (screen === "more") {
    return { href: "/(tabs)/more" };
  }

  return null;
}
