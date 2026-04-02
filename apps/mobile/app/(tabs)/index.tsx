import { type PropsWithChildren, useEffect, useMemo } from "react";
import { View, Pressable, Text } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import {
  ActionButton,
  Card,
  Divider,
  Heading,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  NoticeCard,
  Pill,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { useThemeStyles } from "../../src/components/primitives";
import { WorkContextCard } from "../../src/components/work-context";
import { api } from "../../src/lib/api";
import {
  formatCompactNumber,
  formatMoney,
  formatRelativeTime,
  getJobStatusTone,
  summarizeUsage,
} from "../../src/lib/dashboard";
import {
  buildHomeSnapshot,
  getDefaultCollapsedHomeSectionIds,
  type HomeSectionId,
} from "../../src/lib/home-dashboard";
import { describeCollectionState, describeLastUpdated } from "../../src/lib/screen-state";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";
import { buildRestorableSurfaceHref, buildSurfaceHref } from "../../src/lib/work-context";
import { getEmptySurfacePrompt, getWorkspaceAccessBanner } from "../../src/lib/access-states";
import { trackActivationCheckpoint } from "../../src/lib/activation-events";

const pushRoute = (href: string) => router.push(href as Parameters<typeof router.push>[0]);

function isHomeSectionCollapsed(collapsedSectionIds: string[], sectionId: HomeSectionId) {
  return collapsedSectionIds.includes(sectionId);
}

function toggleHomeSection(collapsedSectionIds: string[], sectionId: HomeSectionId) {
  return collapsedSectionIds.includes(sectionId)
    ? collapsedSectionIds.filter((candidate) => candidate !== sectionId)
    : [...collapsedSectionIds, sectionId];
}

import { StackableCard } from "../../src/components/primitives";

export default function HomeScreen() {
  const { tokens } = useThemeStyles();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("home");
  const workContext = useWorkContextStore((state) =>
    getWorkspaceSelection(state.selectionsByWorkspace, workspaceId),
  );
  const setCollapsedHomeSectionIds = useWorkContextStore(
    (state) => state.setCollapsedHomeSectionIds,
  );
  const setHomeSectionsCustomized = useWorkContextStore((state) => state.setHomeSectionsCustomized);
  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => {
      if (!workspaceId) {
        throw new Error("Workspace is unavailable.");
      }
      return api.fetchOverview(workspaceId);
    },
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });

  const snapshot = useMemo(() => buildHomeSnapshot(overviewQuery.data), [overviewQuery.data]);
  const usage = useMemo(
    () => summarizeUsage(overviewQuery.data?.usageSummary ?? null),
    [overviewQuery.data?.usageSummary],
  );
  const projectsById = useMemo(
    () => new Map((overviewQuery.data?.projects ?? []).map((project) => [project.id, project])),
    [overviewQuery.data?.projects],
  );
  const currentThread =
    overviewQuery.data?.chatSessions.find(
      (chatSession) => chatSession.id === workContext.chatSessionId,
    ) ??
    snapshot.activeChatSessions[0] ??
    null;
  const currentProject =
    overviewQuery.data?.projects.find((project) => project.id === workContext.projectId) ??
    (currentThread?.projectId ? (projectsById.get(currentThread.projectId) ?? null) : null) ??
    snapshot.recentProjects[0]?.project ??
    null;
  const workspaceStatus = overviewQuery.data?.workspace.status ?? "active";
  const workspaceName = overviewQuery.data?.workspace.name ?? "Flaude";
  const accessBanner = getWorkspaceAccessBanner({
    planId: overviewQuery.data?.workspace.planId ?? null,
    status: overviewQuery.data?.workspace.status ?? null,
  });
  const activeTerminal =
    snapshot.activeTerminalSessions[0] ?? snapshot.recentTerminalSessions[0] ?? null;
  const currentTerminal =
    overviewQuery.data?.terminalSessions.find(
      (terminalSession) => terminalSession.id === workContext.terminalSessionId,
    ) ?? activeTerminal;
  const loadingState = describeCollectionState({
    emptyDetail:
      "Once this workspace has chats, terminal sessions, projects, or alerts, Home will summarize them here.",
    emptyTitle: "No recent work yet",
    error: overviewQuery.error,
    hasData: Boolean(overviewQuery.data),
    isFetching: overviewQuery.isFetching,
    isLoading: overviewQuery.isLoading,
    updatedAt: overviewQuery.dataUpdatedAt,
  });
  const collapsedSectionIds = workContext.homeSectionsCustomized
    ? workContext.collapsedHomeSectionIds
    : getDefaultCollapsedHomeSectionIds(snapshot);
  const primaryAction = snapshot.blockedJobs[0]
    ? {
        detail: "Blocked work exists and needs a decision before progress can continue.",
        label: "Review blocked work",
        onPress: () =>
          pushRoute(
            buildRestorableSurfaceHref(
              "terminal",
              { jobId: snapshot.blockedJobs[0].id },
              { projectId: snapshot.blockedJobs[0].projectId },
            ),
          ),
        tone: "danger" as const,
      }
    : activeTerminal
      ? {
          detail: activeTerminal.lastCommandAt
            ? `${activeTerminal.title} is the fastest way back into direct command work.`
            : `${activeTerminal.title} is open and ready for a first command.`,
          label: "Resume CLI",
          onPress: () =>
            pushRoute(
              buildRestorableSurfaceHref(
                "terminal",
                { terminalSessionId: activeTerminal.id },
                { projectId: activeTerminal.projectId },
              ),
            ),
          tone: activeTerminal.status === "running" ? ("primary" as const) : ("secondary" as const),
        }
      : currentThread
        ? {
            detail: `${currentThread.title} is the most recent chat thread in this workspace.`,
            label: "Continue chat",
            onPress: () =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "chat",
                  { chatSessionId: currentThread.id },
                  { projectId: currentThread.projectId ?? currentProject?.id ?? null },
                ),
              ),
            tone: "primary" as const,
          }
        : snapshot.recentProjects[0]
          ? {
              detail: `${snapshot.recentProjects[0].project.name} was the most recently active project.`,
              label: "Open project",
              onPress: () =>
                pushRoute(`/project/${encodeURIComponent(snapshot.recentProjects[0].project.id)}`),
              tone: "secondary" as const,
            }
          : null;

  useEffect(() => {
    if (!workspaceId || !overviewQuery.data) {
      return;
    }

    void trackActivationCheckpoint({
      checkpoint:
        accessBanner?.tone === "danger"
          ? "workspace.blocked_viewed"
          : "workspace.activation_viewed",
      detail: accessBanner?.detail ?? "Viewed Home activation context.",
      surface: "Home",
      workspaceId,
    });
  }, [accessBanner, overviewQuery.data, workspaceId]);

  function toggleSection(sectionId: HomeSectionId) {
    if (!workspaceId) {
      return;
    }
    setHomeSectionsCustomized(workspaceId, true);
    setCollapsedHomeSectionIds(workspaceId, toggleHomeSection(collapsedSectionIds, sectionId));
  }

  return (
    <Screen>
      <SectionTitle eyebrow="Home" title={workspaceName} />

      {/* Compact workspace status strip */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 4 }}>
        <Pressable onPress={() => pushRoute("/(tabs)/more")} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accessBanner?.tone === "danger" ? "#ef4444" : workspaceStatus === "active" ? "#22c55e" : "#f59e0b" }} />
          <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 11, color: tokens.text, fontWeight: "600" }}>{workspaceName}</Text>
          <Feather name="chevron-right" size={10} color={tokens.textMuted} />
        </Pressable>

        {currentProject ? (
          <Pressable onPress={() => pushRoute(`/project/${encodeURIComponent(currentProject.id)}`)} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: tokens.border }}>
            <Feather name="folder" size={10} color={tokens.textMuted} />
            <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.textMuted }}>{currentProject.name}</Text>
          </Pressable>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: "auto" }}>
          <ActionButton
            onPress={() => pushRoute(buildRestorableSurfaceHref("chat", currentThread ? { chatSessionId: currentThread.id } : {}, { projectId: currentThread?.projectId ?? currentProject?.id ?? null }))}
            size="compact" tone="primary"
          >
            Chat
          </ActionButton>
          <ActionButton
            onPress={() => pushRoute(currentTerminal ? buildRestorableSurfaceHref("terminal", { terminalSessionId: currentTerminal.id }, { projectId: currentTerminal.projectId ?? currentProject?.id ?? null }) : "/(tabs)/terminal")}
            size="compact" tone="secondary"
          >
            CLI
          </ActionButton>
        </View>
      </View>

      {/* Budget/metrics as collapsible — default collapsed */}
      <StackableCard
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "last_24h") !== false ? true : isHomeSectionCollapsed(collapsedSectionIds, "last_24h")}
        count={`${formatMoney(Math.max(usage.budgetRemainingCents, 0))} left`}
        detail="Spend, forecast, and run counts"
        onToggle={() => toggleSection("last_24h")}
        title="Budget & metrics"
      >
        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(usage.forecastTokens)} forecast tokens`}
            label="Forecast"
            tone={usage.budgetState}
            value={formatMoney(usage.forecastCostCents)}
          />
          <MetricCard
            detail={`${formatCompactNumber(snapshot.counts.activeChats)} recent threads`}
            label="Chat"
            tone={snapshot.counts.activeChats > 0 ? "primary" : "neutral"}
            value={formatCompactNumber(snapshot.counts.activeChats)}
          />
          <MetricCard
            detail={`${formatCompactNumber(snapshot.counts.activeTerminals)} active sessions`}
            label="CLI"
            tone={snapshot.counts.activeTerminals > 0 ? "warning" : "neutral"}
            value={formatCompactNumber(snapshot.counts.activeTerminals)}
          />
          <MetricCard
            detail={`${formatCompactNumber(snapshot.counts.alerts)} alerts or inbox items`}
            label="Attention"
            tone={snapshot.counts.alerts > 0 || snapshot.counts.blocked > 0 ? "warning" : "success"}
            value={formatCompactNumber(snapshot.counts.alerts + snapshot.counts.blocked)}
          />
        </MetricGrid>
      </StackableCard>

      <StackableCard
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "attention")}
        count={formatCompactNumber(
          snapshot.counts.alerts + snapshot.counts.failed + snapshot.counts.blocked,
        )}
        detail="Blocked work, failed work, queue pressure, and alerts"
        onToggle={() => toggleSection("attention")}
        title="Needs attention"
      >
        {snapshot.blockedJobs.slice(0, 3).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone="danger">blocked</Pill>}
            detail={job.command ?? job.type.replaceAll("_", " ")}
            onPress={() =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "terminal",
                  { jobId: job.id },
                  { projectId: job.projectId },
                ),
              )
            }
            title="Blocked action"
          />
        ))}
        {snapshot.failedJobs
          .filter((job) => job.status !== "blocked_by_policy")
          .slice(0, 3)
          .map((job) => (
            <ListRow
              key={job.id}
              accessory={<Pill tone="danger">{job.status.replaceAll("_", " ")}</Pill>}
              detail={`${job.command ?? job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
              onPress={() =>
                pushRoute(
                  buildRestorableSurfaceHref(
                    "terminal",
                    { jobId: job.id },
                    { projectId: job.projectId },
                  ),
                )
              }
              title="Failed work"
            />
          ))}
        {snapshot.queuedJobs.slice(0, 2).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone="warning">queued</Pill>}
            detail={`${job.command ?? job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "terminal",
                  { jobId: job.id },
                  { projectId: job.projectId },
                ),
              )
            }
            title="Queued work"
          />
        ))}
        {snapshot.alerts.slice(0, 3).map((notification) => (
          <ListRow
            key={notification.id}
            accessory={<Pill tone="primary">alert</Pill>}
            detail={notification.body}
            onPress={() =>
              pushRoute(buildSurfaceHref("inbox", { notificationId: notification.id }))
            }
            title={notification.title}
          />
        ))}
        {!snapshot.blockedJobs.length &&
        !snapshot.failedJobs.length &&
        !snapshot.queuedJobs.length &&
        !snapshot.alerts.length ? (
          <NoticeCard title="Nothing urgent" tone="success">
            No failed, blocked, queued, or unread items need attention right now.
          </NoticeCard>
        ) : null}
      </StackableCard>

      <StackableCard
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "threads")}
        count={formatCompactNumber(snapshot.activeChatSessions.length)}
        detail="Recent active chats and reusable threads"
        onToggle={() => toggleSection("threads")}
        title="Active chats"
      >
        {snapshot.activeChatSessions.map((chatSession) => (
          <ListRow
            key={chatSession.id}
            accessory={<Pill tone="primary">{chatSession.providerId}</Pill>}
            detail={[
              chatSession.projectId
                ? (projectsById.get(chatSession.projectId)?.name ?? "project")
                : "workspace",
              chatSession.modelId,
              `updated ${formatRelativeTime(chatSession.updatedAt)}`,
            ].join(" · ")}
            onPress={() =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "chat",
                  { chatSessionId: chatSession.id },
                  { projectId: chatSession.projectId },
                ),
              )
            }
            title={chatSession.title}
          />
        ))}
        {!snapshot.activeChatSessions.length ? (
          <NoticeCard
            action={
              <InlineRow>
                <ActionButton onPress={() => pushRoute("/(tabs)/chat")} size="compact" tone="primary">
                  {getEmptySurfacePrompt("home").actionLabel}
                </ActionButton>
                <ActionButton onPress={() => pushRoute("/(tabs)/projects")} size="compact" tone="secondary">
                  Open Projects
                </ActionButton>
              </InlineRow>
            }
            title="No recent chats"
            tone="neutral"
          >
            Start from Chat when you want a fresh thread or project-scoped conversation.
          </NoticeCard>
        ) : null}
      </StackableCard>

      <StackableCard
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "cli")}
        count={formatCompactNumber(snapshot.recentTerminalSessions.length)}
        detail="Active tabs, resumable tabs, and recent builds or deploys"
        onToggle={() => toggleSection("cli")}
        title="CLI & deployments"
      >
        {snapshot.recentTerminalSessions.map((terminalSession) => (
          <ListRow
            key={terminalSession.id}
            accessory={
              <Pill tone={terminalSession.status === "running" ? "warning" : "neutral"}>
                {terminalSession.status}
              </Pill>
            }
            detail={[
              terminalSession.projectId
                ? (projectsById.get(terminalSession.projectId)?.name ?? "project")
                : "workspace",
              terminalSession.lastCommandAt
                ? `last command ${formatRelativeTime(terminalSession.lastCommandAt)}`
                : "No command yet",
            ].join(" · ")}
            onPress={() =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "terminal",
                  { terminalSessionId: terminalSession.id },
                  { projectId: terminalSession.projectId },
                ),
              )
            }
            title={terminalSession.title}
          />
        ))}
        {snapshot.recentDeploymentJobs.slice(0, 3).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone={getJobStatusTone(job.status)}>{job.type}</Pill>}
            detail={`${job.command ?? job.type} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "terminal",
                  { jobId: job.id },
                  { projectId: job.projectId },
                ),
              )
            }
            title="Build or deploy"
          />
        ))}
        {!snapshot.recentTerminalSessions.length && !snapshot.recentDeploymentJobs.length ? (
          <NoticeCard
            action={
              <InlineRow>
                <ActionButton onPress={() => pushRoute("/(tabs)/terminal")} size="compact" tone="primary">
                  Open CLI
                </ActionButton>
                <ActionButton onPress={() => pushRoute("/(tabs)/chat")} size="compact" tone="secondary">
                  Open Chat
                </ActionButton>
              </InlineRow>
            }
            title="CLI is quiet"
            tone="neutral"
          >
            Start a new CLI tab when you need direct command work, or open Chat for intent-first work.
          </NoticeCard>
        ) : null}
      </StackableCard>

      <StackableCard
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "projects")}
        count={formatCompactNumber(snapshot.recentProjects.length)}
        detail="Recently updated projects and their latest delivery posture"
        onToggle={() => toggleSection("projects")}
        title="Projects"
      >
        {snapshot.recentProjects.map(({ posture, project }) => (
          <ListRow
            key={project.id}
            accessory={<Pill tone={posture.previewTone}>{posture.previewLabel}</Pill>}
            detail={`${posture.buildLabel} · ${posture.deployLabel}`}
            onPress={() => pushRoute(`/project/${encodeURIComponent(project.id)}`)}
            title={project.name}
          />
        ))}
        {!snapshot.recentProjects.length ? (
          <NoticeCard
            action={
              <InlineRow>
                <ActionButton onPress={() => pushRoute("/(tabs)/chat")} size="compact" tone="primary">
                  Start chat
                </ActionButton>
                <ActionButton onPress={() => pushRoute("/(tabs)/projects")} size="compact" tone="secondary">
                  Open Projects
                </ActionButton>
              </InlineRow>
            }
            title="No active projects"
            tone="neutral"
          >
            Projects appear here once files, previews, builds, or deploy jobs start moving.
          </NoticeCard>
        ) : null}
      </StackableCard>

      <StackableCard
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "last_24h")}
        count={formatCompactNumber(snapshot.completedLast24h.length)}
        detail="Work completed or settled in the last 24 hours"
        onToggle={() => toggleSection("last_24h")}
        title="Completed last 24h"
      >
        {snapshot.completedLast24h.slice(0, 6).map((job) => (
          <ListRow
            key={job.id}
            accessory={
              <Pill tone={getJobStatusTone(job.status)}>{job.status.replaceAll("_", " ")}</Pill>
            }
            detail={`${job.command ?? job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() =>
              pushRoute(
                job.projectId
                  ? `/project/${encodeURIComponent(job.projectId)}`
                  : `/(tabs)/terminal?jobId=${encodeURIComponent(job.id)}`,
              )
            }
            title={job.type.replaceAll("_", " ")}
          />
        ))}
        {!snapshot.completedLast24h.length ? (
          <NoticeCard
            action={
              <InlineRow>
                <ActionButton onPress={() => pushRoute("/(tabs)/usage")} size="compact" tone="primary">
                  Open Usage
                </ActionButton>
                <ActionButton onPress={() => pushRoute("/(tabs)/chat")} size="compact" tone="secondary">
                  Start chat
                </ActionButton>
              </InlineRow>
            }
            title="No settled work yet"
            tone="neutral"
          >
            Completed work will accumulate here after the first chat, CLI, build, or deploy actions settle.
          </NoticeCard>
        ) : null}
      </StackableCard>
    </Screen>
  );
}
