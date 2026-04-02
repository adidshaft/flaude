import { type PropsWithChildren, useEffect, useMemo } from "react";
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

function HomeSection({
  collapsed,
  children,
  count,
  detail,
  onToggle,
  title,
}: PropsWithChildren<{
  collapsed: boolean;
  count?: string;
  detail: string;
  onToggle: () => void;
  title: string;
}>) {
  return (
    <Card>
      <InlineRow>
        <Heading level={3}>{title}</Heading>
        {count ? <Pill tone="neutral">{count}</Pill> : null}
        <ActionButton onPress={onToggle} size="compact" tone="ghost">
          {collapsed ? "show" : "hide"}
        </ActionButton>
      </InlineRow>
      {detail ? <Muted>{detail}</Muted> : null}
      {!collapsed ? (
        <>
          <Divider />
          {children}
        </>
      ) : null}
    </Card>
  );
}

export default function HomeScreen() {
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

      <WorkContextCard
        actions={
          <>
            <ActionButton
              onPress={() =>
                pushRoute(
                  buildRestorableSurfaceHref(
                    "chat",
                    currentThread ? { chatSessionId: currentThread.id } : {},
                    { projectId: currentThread?.projectId ?? currentProject?.id ?? null },
                  ),
                )
              }
              size="compact"
              tone="primary"
            >
              Chat
            </ActionButton>
            <ActionButton
              onPress={() =>
                pushRoute(
                  buildRestorableSurfaceHref(
                    "terminal",
                    currentTerminal ? { terminalSessionId: currentTerminal.id } : {},
                    { projectId: currentTerminal?.projectId ?? currentProject?.id ?? null },
                  ),
                )
              }
              size="compact"
              tone="secondary"
            >
              CLI
            </ActionButton>
          </>
        }
        items={[
          {
            detail: workspaceId
              ? accessBanner?.detail ?? "Switch or re-authenticate from More before continuing."
              : "Switch or re-authenticate from More before continuing.",
            label: "Workspace",
            onPress: () => pushRoute("/(tabs)/more"),
            statusLabel: accessBanner?.title ?? workspaceStatus,
            statusTone: accessBanner?.tone ?? (workspaceStatus === "active" ? "success" : "warning"),
            value: workspaceName,
          },
          {
            detail: currentProject
              ? "Project-scoped work is available from Chat, CLI, or project detail."
              : "No project selected yet.",
            label: "Project",
            statusLabel: currentProject ? "scoped" : "workspace-wide",
            statusTone: currentProject ? "primary" : "neutral",
            value: currentProject?.name ?? "Workspace-wide",
            onPress: currentProject
              ? () => pushRoute(`/project/${encodeURIComponent(currentProject.id)}`)
              : () => pushRoute("/(tabs)/projects"),
          },
          {
            detail: currentTerminal
              ? `${currentTerminal.title} · ${currentTerminal.lastCommandAt ? `last command ${formatRelativeTime(currentTerminal.lastCommandAt)}` : "ready"}`
              : "No CLI session has been started yet.",
            label: "CLI",
            onPress: currentTerminal
              ? () =>
                  pushRoute(
                    buildRestorableSurfaceHref(
                      "terminal",
                      { terminalSessionId: currentTerminal.id },
                      { projectId: currentTerminal.projectId },
                    ),
                  )
              : () => pushRoute("/(tabs)/terminal"),
            statusLabel: currentTerminal ? currentTerminal.status : "quiet",
            statusTone: currentTerminal
              ? currentTerminal.status === "running"
                ? "warning"
                : "neutral"
              : "neutral",
            value: currentTerminal?.title ?? "No active tab",
          },
          {
            detail: currentThread
              ? `${currentThread.modelId} · updated ${formatRelativeTime(currentThread.updatedAt)}`
              : "No recent thread selected yet.",
            label: "Thread",
            statusLabel: currentThread ? "ready" : "new",
            statusTone: currentThread ? "primary" : "neutral",
            value: currentThread?.title ?? "Start a chat",
            onPress: currentThread
              ? () =>
                  pushRoute(
                    buildRestorableSurfaceHref(
                      "chat",
                      { chatSessionId: currentThread.id },
                      { projectId: currentThread.projectId ?? currentProject?.id ?? null },
                    ),
                  )
              : () => pushRoute("/(tabs)/chat"),
          },
        ]}
            title="Workspace context"
      />

      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Sign in again or switch workspaces from More before using Chat, CLI, or project routes.
        </NoticeCard>
      ) : null}
      {accessBanner ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => pushRoute("/(tabs)/more")} size="compact" tone="secondary">
              {accessBanner.actionLabel}
            </ActionButton>
          }
          title={accessBanner.title}
          tone={accessBanner.tone}
        >
          {accessBanner.detail}
        </NoticeCard>
      ) : null}
      {loadingState ? (
        <NoticeCard
          action={
            overviewQuery.error ? (
              <ActionButton
                onPress={() => void overviewQuery.refetch()}
                size="compact"
                tone="secondary"
              >
                Retry home
              </ActionButton>
            ) : undefined
          }
          title={loadingState.title}
          tone={loadingState.tone}
        >
          {loadingState.detail}
        </NoticeCard>
      ) : null}

      {primaryAction ? (
        <Card>
          <InlineRow>
            <Heading level={3}>Return to work</Heading>
            <Pill tone={primaryAction.tone === "danger" ? "danger" : "primary"}>next</Pill>
          </InlineRow>
          <Heading level={2}>{primaryAction.label}</Heading>
          <Muted>{primaryAction.detail}</Muted>
          <InlineRow>
            <ActionButton onPress={primaryAction.onPress} tone={primaryAction.tone}>
              {primaryAction.label}
            </ActionButton>
            {currentThread ? (
              <ActionButton
                onPress={() =>
                  pushRoute(
                    buildRestorableSurfaceHref(
                      "chat",
                      { chatSessionId: currentThread.id },
                      { projectId: currentThread.projectId ?? currentProject?.id ?? null },
                    ),
                  )
                }
                tone="secondary"
              >
                Recent thread
              </ActionButton>
            ) : null}
            {activeTerminal ? (
              <ActionButton
                onPress={() =>
                  pushRoute(
                    buildRestorableSurfaceHref(
                      "terminal",
                      { terminalSessionId: activeTerminal.id },
                      { projectId: activeTerminal.projectId ?? currentProject?.id ?? null },
                    ),
                  )
                }
                tone="secondary"
              >
                Recent CLI
              </ActionButton>
            ) : null}
          </InlineRow>
        </Card>
      ) : null}

      <Card compact variant="subtle">
        <InlineRow>
          <Pill tone={workspaceStatus === "active" ? "success" : "warning"}>{workspaceStatus}</Pill>
          <Pill tone={snapshot.counts.activeJobs > 0 ? "warning" : "neutral"}>
            {formatCompactNumber(snapshot.counts.activeJobs)} active
          </Pill>
          <Pill tone={snapshot.counts.blocked > 0 ? "danger" : "neutral"}>
            {formatCompactNumber(snapshot.counts.blocked)} blocked
          </Pill>
          {describeLastUpdated(overviewQuery.dataUpdatedAt) ? (
            <Pill tone="neutral">{describeLastUpdated(overviewQuery.dataUpdatedAt)}</Pill>
          ) : null}
        </InlineRow>

        <InlineRow>
          <Heading level={2}>{formatMoney(Math.max(usage.budgetRemainingCents, 0))} left</Heading>
          <Muted>
            {snapshot.counts.activeJobs > 0
              ? `${formatCompactNumber(snapshot.counts.activeJobs)} active`
              : snapshot.counts.completedLast24h > 0
                ? `${formatCompactNumber(snapshot.counts.completedLast24h)} settled`
                : "Idle"}
          </Muted>
        </InlineRow>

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

        <InlineRow>
          <ActionButton
            onPress={() =>
              pushRoute(
                buildRestorableSurfaceHref(
                  "chat",
                  currentThread ? { chatSessionId: currentThread.id } : {},
                  { projectId: currentThread?.projectId ?? currentProject?.id ?? null },
                ),
              )
            }
            tone="primary"
          >
            Continue in chat
          </ActionButton>
          <ActionButton
            onPress={() =>
              pushRoute(
                currentTerminal
                  ? buildRestorableSurfaceHref(
                      "terminal",
                      { terminalSessionId: currentTerminal.id },
                      { projectId: currentTerminal.projectId ?? currentProject?.id ?? null },
                    )
                  : "/(tabs)/terminal",
              )
            }
            tone="secondary"
          >
            Open CLI
          </ActionButton>
          <ActionButton onPress={() => pushRoute("/(tabs)/usage")} tone="secondary">
            Usage
          </ActionButton>
        </InlineRow>
      </Card>

      <HomeSection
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
      </HomeSection>

      <HomeSection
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
      </HomeSection>

      <HomeSection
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
      </HomeSection>

      <HomeSection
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
      </HomeSection>

      <HomeSection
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
      </HomeSection>
    </Screen>
  );
}
