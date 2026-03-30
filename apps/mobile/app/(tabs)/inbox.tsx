import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "react-native";
import { Card, ActionButton, Screen, SectionTitle, Muted } from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

export default function InboxScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive();
  const queryClient = useQueryClient();
  const notificationsQuery = useQuery({
    enabled: screenActive,
    queryFn: () => api.fetchNotifications(workspaceId),
    queryKey: ["notifications", workspaceId],
  });

  return (
    <Screen>
      <SectionTitle
        eyebrow="Inbox"
        title="Notifications and follow-up"
        detail="Completed jobs, policy blocks, and failures land here so interrupted sessions reopen into something precise."
      />

      {notificationsQuery.data?.notifications.map((notification) => (
        <Card key={notification.id}>
          <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>{notification.title}</Text>
          <Muted>{notification.body}</Muted>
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
