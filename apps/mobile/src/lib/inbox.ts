import { resolveNotificationRoute, type NotificationData } from "./notification-routing";

export type InboxNotification = {
  body: string;
  createdAt: string;
  entityId: string;
  entityType: string;
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  title: string;
};

export function sortInboxNotifications(notifications: InboxNotification[]) {
  return [...notifications].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
}

export function getInboxNotificationTargetLabel(payload: NotificationData) {
  const route = resolveNotificationRoute(payload);
  if (!route) {
    return "No related context";
  }
  if (route.href.startsWith("/project/")) {
    return "Open project";
  }
  if (route.href.startsWith("/(tabs)/terminal")) {
    return "Open terminal";
  }
  if (route.href.startsWith("/(tabs)/chat")) {
    return "Open chat";
  }
  if (route.href.startsWith("/(tabs)/usage")) {
    return "Open usage";
  }
  if (route.href.startsWith("/(tabs)/inbox")) {
    return "Open inbox";
  }
  return "Open context";
}

export function getInboxNotificationActionLabel(notification: Pick<InboxNotification, "payload">) {
  return getInboxNotificationTargetLabel(notification.payload);
}

export function getInboxNotificationContextLabel(notification: Pick<InboxNotification, "kind">) {
  switch (notification.kind) {
    case "job":
      return "Job update";
    case "usage":
      return "Usage update";
    case "policy":
      return "Policy update";
    case "security":
      return "Security alert";
    default:
      return notification.kind.replaceAll("_", " ");
  }
}

export function getInboxNotificationSummary(notification: Pick<InboxNotification, "kind" | "payload" | "readAt">) {
  const targetLabel = getInboxNotificationTargetLabel(notification.payload);
  if (!notification.readAt) {
    return `${targetLabel} first so the follow-up stays attached to the original alert.`;
  }

  return `${targetLabel} again if you need to reopen the related context.`;
}

export function getInboxNotificationTone(
  notification: Pick<InboxNotification, "kind" | "readAt">,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  if (!notification.readAt && (notification.kind === "policy" || notification.kind === "security")) {
    return "danger";
  }
  if (!notification.readAt) {
    return "primary";
  }
  if (notification.kind === "usage") {
    return "warning";
  }
  return "neutral";
}
