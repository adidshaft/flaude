import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { Card, ActionButton, Screen, SectionTitle, Muted, Pill, InlineRow, Heading, NoticeCard } from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import {
  getInboxNotificationActionLabel,
  getInboxNotificationContextLabel,
  getInboxNotificationSummary,
  getInboxNotificationTone,
  sortInboxNotifications,
} from "../../src/lib/inbox";
import { resolveNotificationRoute } from "../../src/lib/notification-routing";
import { getFreshnessState, getSurfaceErrorSummary } from "../../src/lib/surface-feedback";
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
  const notifications = useMemo(
    () => sortInboxNotifications(notificationsQuery.data?.notifications ?? []),
    [notificationsQuery.data?.notifications],
  );
  const freshness = getFreshnessState(notificationsQuery.dataUpdatedAt);
  const errorSummary = notificationsQuery.error ? getSurfaceErrorSummary(notificationsQuery.error) : null;

  return (
    <Screen>
      <SectionTitle
        eyebrow="Inbox"
        title="Alerts and next actions"
        detail="Completed work, failures, and policy/security events land here with the most specific reopen path Flaude can safely provide."
      />

      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Pick a workspace before reopening notification history or related context.
        </NoticeCard>
      ) : null}
      {notificationsQuery.isLoading ? (
        <NoticeCard title="Loading inbox" tone="primary">
          Pulling the latest alerts for this workspace.
        </NoticeCard>
      ) : null}
      {errorSummary ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => void notificationsQuery.refetch()} size="compact" tone="secondary">
              Retry inbox
            </ActionButton>
          }
          title={errorSummary.title}
          tone={errorSummary.tone}
        >
          {notifications.length
            ? `${errorSummary.detail} Showing the last durable snapshot below.`
            : errorSummary.detail}
        </NoticeCard>
      ) : null}
      {notifications.length ? (
        <Card compact>
          <InlineRow>
            <Pill tone={notifications.some((notification) => !notification.readAt) ? "primary" : "neutral"}>
              {notifications.some((notification) => !notification.readAt) ? "needs review" : "all read"}
            </Pill>
            <Pill tone={freshness.tone}>{freshness.label}</Pill>
            {notificationsQuery.isFetching && !notificationsQuery.isLoading ? <Pill tone="primary">refreshing</Pill> : null}
          </InlineRow>
          <Muted>{freshness.detail}</Muted>
        </Card>
      ) : null}

      {notifications.map((notification) => (
        <Card key={notification.id} variant={notification.id === params.notificationId ? "raised" : "default"}>
          <InlineRow>
            <Pill tone={getInboxNotificationTone(notification)}>{!notification.readAt ? "Unread" : "Read"}</Pill>
            <Pill tone="neutral">{notification.kind}</Pill>
            <Pill tone="neutral">{getInboxNotificationContextLabel(notification)}</Pill>
          </InlineRow>
          <Heading level={3}>{notification.title}</Heading>
          <Muted>{notification.body}</Muted>
          <Muted>{getInboxNotificationSummary(notification)}</Muted>
          {notification.id === params.notificationId ? (
            <Muted>This alert reopened directly from a push or deep link.</Muted>
          ) : null}
          <InlineRow>
            {resolveNotificationRoute(notification.payload) ? (
              <ActionButton
                onPress={() => router.push(resolveNotificationRoute(notification.payload)!.href as never)}
                size="compact"
                tone="secondary"
              >
                {getInboxNotificationActionLabel(notification)}
              </ActionButton>
            ) : (
              <Pill tone="neutral">review only</Pill>
            )}
            {!notification.readAt ? (
              <ActionButton
                onPress={() =>
                  void api.markNotificationRead(notification.id).then(() =>
                    queryClient.invalidateQueries({ queryKey: ["notifications", workspaceId] }),
                  )
                }
                size="compact"
                tone="secondary"
              >
                Mark read
              </ActionButton>
            ) : null}
          </InlineRow>
        </Card>
      ))}
      {!workspaceId ? null : !notifications.length && !notificationsQuery.isLoading ? (
        <NoticeCard title="Inbox clear" tone="success">
          No alerts need review right now. New runs, failures, policy blocks, and delivery issues will reopen here.
        </NoticeCard>
      ) : null}
    </Screen>
  );
}
