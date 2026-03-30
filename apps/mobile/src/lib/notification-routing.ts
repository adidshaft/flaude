export type NotificationRouteTarget = {
  href: string;
};

export type NotificationData = Record<string, unknown> | null | undefined;

export function resolveNotificationRoute(data: NotificationData): NotificationRouteTarget | null {
  if (!data) {
    return null;
  }

  const directPath = typeof data.path === "string" ? data.path : null;
  if (directPath) {
    return {
      href: directPath.startsWith("/") ? directPath : `/${directPath}`,
    };
  }

  const entityType = typeof data.entityType === "string" ? data.entityType : null;
  const entityId = typeof data.entityId === "string" ? data.entityId : null;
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

  if (entityType === "notification" && entityId) {
    return {
      href: `/(tabs)/inbox?notificationId=${encodeURIComponent(entityId)}`,
    };
  }

  const screen = typeof data.screen === "string" ? data.screen : null;
  if (screen === "usage") {
    return { href: "/(tabs)/usage" };
  }

  return null;
}
