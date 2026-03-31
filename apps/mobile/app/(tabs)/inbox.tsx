import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Card, ActionButton, Screen, SectionTitle, Muted, Pill, InlineRow, Heading } from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { resolveNotificationRoute } from "../../src/lib/notification-routing";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

export default function InboxScreen() {
  const params = useLocalSearchParams<{ notificationId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("inbox");
  const queryClient = useQueryClient();
  const notificationsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchNotifications(workspaceId),
    queryKey: ["notifications", workspaceId],
    staleTime: 30_000,
  });

  return (
    <Screen>
      <SectionTitle
        eyebrow="Inbox"
        title="Notifications and follow-up"
        detail="Completed jobs, policy blocks, and failures land here so interrupted sessions reopen into something precise."
      />

      {notificationsQuery.data?.notifications.map((notification) => (
        <Card key={notification.id} variant={notification.id === params.notificationId ? "raised" : "default"}>
          <InlineRow>
            <Pill tone={!notification.readAt ? "primary" : "neutral"}>
              {!notification.readAt ? "Unread" : "Read"}
            </Pill>
            <Pill tone="neutral">{notification.kind}</Pill>
          </InlineRow>
          <Heading level={3}>{notification.title}</Heading>
          <Muted>{notification.body}</Muted>
          {notification.id === params.notificationId ? (
            <Muted>This notification was reopened directly from a push or deep link.</Muted>
          ) : null}
          {resolveNotificationRoute(notification.payload) ? (
            <ActionButton
              onPress={() => router.push(resolveNotificationRoute(notification.payload)!.href as never)}
              tone="secondary"
            >
              Open related context
            </ActionButton>
          ) : null}
          {!notification.readAt ? (
            <ActionButton
              onPress={() =>
                void api.markNotificationRead(notification.id).then(() =>
                  queryClient.invalidateQueries({ queryKey: ["notifications", workspaceId] }),
                )
              }
              tone="secondary"
            >
              Mark read
            </ActionButton>
          ) : null}
        </Card>
      ))}
      {!notificationsQuery.data?.notifications.length ? (
        <Card>
          <Muted>No notifications yet.</Muted>
        </Card>
      ) : null}
    </Screen>
  );
}
