import { type PropsWithChildren, useMemo } from "react";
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
import { formatCompactNumber, formatMoney, formatRelativeTime, getJobStatusTone, summarizeUsage } from "../../src/lib/dashboard";
import { buildHomeSnapshot } from "../../src/lib/home-dashboard";
import { describeCollectionState, describeLastUpdated } from "../../src/lib/screen-state";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";

type HomeSectionId = "attention" | "cli" | "last_24h" | "projects" | "threads";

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
        <ActionButton onPress={onToggle} size="compact" tone="secondary">
          {collapsed ? "Expand" : "Collapse"}
        </ActionButton>
      </InlineRow>
      <Muted>{detail}</Muted>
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
  const workContext = useWorkContextStore((state) => getWorkspaceSelection(state.selectionsByWorkspace, workspaceId));
  const setCollapsedHomeSectionIds = useWorkContextStore((state) => state.setCollapsedHomeSectionIds);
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
  const usage = useMemo(() => summarizeUsage(overviewQuery.data?.usageSummary ?? null), [overviewQuery.data?.usageSummary]);
  const currentProject =
    overviewQuery.data?.projects.find((project) => project.id === workContext.projectId) ??
    snapshot.recentProjects[0]?.project ??
    null;
  const workspaceStatus = overviewQuery.data?.workspace.status ?? "active";
  const workspaceName = overviewQuery.data?.workspace.name ?? "Flaude";
  const activeTerminal = snapshot.activeTerminalSessions[0] ?? snapshot.recentTerminalSessions[0] ?? null;
  const loadingState = describeCollectionState({
    emptyDetail: "Once this workspace has chats, terminal sessions, projects, or alerts, Home will summarize them here.",
    emptyTitle: "No recent work yet",
    error: overviewQuery.error,
    hasData: Boolean(overviewQuery.data),
    isFetching: overviewQuery.isFetching,
    isLoading: overviewQuery.isLoading,
    updatedAt: overviewQuery.dataUpdatedAt,
  });
  const collapsedSectionIds = workContext.collapsedHomeSectionIds;

  function toggleSection(sectionId: HomeSectionId) {
    if (!workspaceId) {
      return;
    }
    setCollapsedHomeSectionIds(workspaceId, toggleHomeSection(collapsedSectionIds, sectionId));
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="Home"
        title={workspaceName}
        detail="A compact operations snapshot for current work, recent work, spend posture, and the next safe jump on mobile."
      />

      <WorkContextCard
        actions={
          <>
            <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="primary">
              Chat
            </ActionButton>
            <ActionButton onPress={() => router.push("/(tabs)/terminal")} size="compact" tone="secondary">
              CLI
            </ActionButton>
            <ActionButton onPress={() => router.push("/(tabs)/projects")} size="compact" tone="secondary">
              Projects
            </ActionButton>
          </>
        }
        detail="Home keeps workspace, current project, and the most relevant CLI lane visible before you move deeper."
        items={[
          {
            detail: workspaceId ?? "Switch or re-authenticate from More before continuing.",
            label: "Workspace",
            statusLabel: workspaceStatus,
            statusTone: workspaceStatus === "active" ? "success" : "warning",
            value: workspaceName,
          },
          {
            detail: currentProject ? "Project-scoped work is available from Chat, CLI, or project detail." : "No project selected yet.",
            label: "Project",
            statusLabel: currentProject ? "scoped" : "workspace-wide",
            statusTone: currentProject ? "primary" : "neutral",
            value: currentProject?.name ?? "Workspace-wide",
          },
          {
            detail: activeTerminal
              ? `${activeTerminal.title} · ${activeTerminal.lastCommandAt ? `last command ${formatRelativeTime(activeTerminal.lastCommandAt)}` : "ready"}`
              : "No CLI session has been started yet.",
            label: "CLI",
            statusLabel: activeTerminal ? activeTerminal.status : "quiet",
            statusTone: activeTerminal ? (activeTerminal.status === "running" ? "warning" : "neutral") : "neutral",
            value: activeTerminal?.title ?? "No active tab",
          },
        ]}
        title="Current context"
      />

      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Sign in again or switch workspaces from More before using Chat, CLI, or project routes.
        </NoticeCard>
      ) : null}
      {loadingState ? (
        <NoticeCard
          action={
            overviewQuery.error
              ? (
                  <ActionButton onPress={() => void overviewQuery.refetch()} size="compact" tone="secondary">
                    Retry home
                  </ActionButton>
                )
              : undefined
          }
          title={loadingState.title}
          tone={loadingState.tone}
        >
          {loadingState.detail}
        </NoticeCard>
      ) : null}

      <Card variant="subtle">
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

        <Heading level={1}>{formatMoney(Math.max(usage.budgetRemainingCents, 0))} left today</Heading>
        <Muted>
          {snapshot.counts.activeJobs > 0
            ? `${formatCompactNumber(snapshot.counts.activeJobs)} work item${snapshot.counts.activeJobs === 1 ? "" : "s"} still moving.`
            : snapshot.counts.completedLast24h > 0
              ? `${formatCompactNumber(snapshot.counts.completedLast24h)} item${snapshot.counts.completedLast24h === 1 ? "" : "s"} settled in the last 24 hours.`
              : "No active background work right now."}
        </Muted>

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
          <ActionButton onPress={() => router.push("/(tabs)/chat")} tone="primary">
            Continue in chat
          </ActionButton>
          <ActionButton
            onPress={() =>
              router.push(
                activeTerminal
                  ? `/(tabs)/terminal?terminalSessionId=${encodeURIComponent(activeTerminal.id)}`
                  : "/(tabs)/terminal",
              )
            }
            tone="secondary"
          >
            Open CLI
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/usage")} tone="secondary">
            Usage
          </ActionButton>
        </InlineRow>
      </Card>

      <HomeSection
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "attention")}
        count={formatCompactNumber(snapshot.counts.alerts + snapshot.counts.failed + snapshot.counts.blocked)}
        detail="Failures, policy blocks, queued work, and alerts stay near the top so the first screen explains what needs review."
        onToggle={() => toggleSection("attention")}
        title="Needs attention"
      >
        {snapshot.blockedJobs.slice(0, 3).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone="danger">blocked</Pill>}
            detail={job.command ?? job.type.replaceAll("_", " ")}
            onPress={() => router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(job.id)}`)}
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
              onPress={() => router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(job.id)}`)}
              title="Failed work"
            />
          ))}
        {snapshot.queuedJobs.slice(0, 2).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone="warning">queued</Pill>}
            detail={`${job.command ?? job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() => router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(job.id)}`)}
            title="Queued work"
          />
        ))}
        {snapshot.alerts.slice(0, 3).map((notification) => (
          <ListRow
            key={notification.id}
            accessory={<Pill tone="primary">alert</Pill>}
            detail={notification.body}
            onPress={() => router.push("/(tabs)/inbox")}
            title={notification.title}
          />
        ))}
        {!snapshot.blockedJobs.length && !snapshot.failedJobs.length && !snapshot.queuedJobs.length && !snapshot.alerts.length ? (
          <NoticeCard title="Nothing urgent" tone="success">
            No failed, blocked, queued, or unread items need attention right now.
          </NoticeCard>
        ) : null}
      </HomeSection>

      <HomeSection
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "threads")}
        count={formatCompactNumber(snapshot.activeChatSessions.length)}
        detail="Recent threads stay grouped here so a returning user can jump back into the right conversation without hunting."
        onToggle={() => toggleSection("threads")}
        title="Active chats and threads"
      >
        {snapshot.activeChatSessions.map((chatSession) => (
          <ListRow
            key={chatSession.id}
            accessory={<Pill tone="primary">{chatSession.providerId}</Pill>}
            detail={`${chatSession.modelId} · updated ${formatRelativeTime(chatSession.updatedAt)}`}
            onPress={() => router.push(`/(tabs)/chat?chatSessionId=${encodeURIComponent(chatSession.id)}`)}
            title={chatSession.title}
          />
        ))}
        {!snapshot.activeChatSessions.length ? (
          <NoticeCard title="No recent chats" tone="neutral">
            Start from Chat when you want a fresh thread or project-scoped conversation.
          </NoticeCard>
        ) : null}
      </HomeSection>

      <HomeSection
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "cli")}
        count={formatCompactNumber(snapshot.recentTerminalSessions.length)}
        detail="CLI sessions stay distinct from chats so you can resume direct command work without losing context."
        onToggle={() => toggleSection("cli")}
        title="CLI sessions and deployments"
      >
        {snapshot.recentTerminalSessions.map((terminalSession) => (
          <ListRow
            key={terminalSession.id}
            accessory={<Pill tone={terminalSession.status === "running" ? "warning" : "neutral"}>{terminalSession.status}</Pill>}
            detail={terminalSession.lastCommandAt ? `last command ${formatRelativeTime(terminalSession.lastCommandAt)}` : "No command yet"}
            onPress={() =>
              router.push(`/(tabs)/terminal?terminalSessionId=${encodeURIComponent(terminalSession.id)}`)
            }
            title={terminalSession.title}
          />
        ))}
        {snapshot.recentDeploymentJobs.slice(0, 3).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone={getJobStatusTone(job.status)}>{job.type}</Pill>}
            detail={`${job.command ?? job.type} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() => router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(job.id)}`)}
            title="Build or deploy"
          />
        ))}
        {!snapshot.recentTerminalSessions.length && !snapshot.recentDeploymentJobs.length ? (
          <NoticeCard title="CLI is quiet" tone="neutral">
            Start a new CLI tab when you need direct command work, or open Chat for intent-first work.
          </NoticeCard>
        ) : null}
      </HomeSection>

      <HomeSection
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "projects")}
        count={formatCompactNumber(snapshot.recentProjects.length)}
        detail="Projects stay visible as recently touched work, but they no longer need to occupy a permanent top-level tab."
        onToggle={() => toggleSection("projects")}
        title="Recently updated projects"
      >
        {snapshot.recentProjects.map(({ posture, project }) => (
          <ListRow
            key={project.id}
            accessory={<Pill tone={posture.previewTone}>{posture.previewLabel}</Pill>}
            detail={`${posture.buildLabel} · ${posture.deployLabel}`}
            onPress={() => router.push(`/project/${encodeURIComponent(project.id)}`)}
            title={project.name}
          />
        ))}
        {!snapshot.recentProjects.length ? (
          <NoticeCard title="No active projects" tone="neutral">
            Projects appear here once files, previews, builds, or deploy jobs start moving.
          </NoticeCard>
        ) : null}
      </HomeSection>

      <HomeSection
        collapsed={isHomeSectionCollapsed(collapsedSectionIds, "last_24h")}
        count={formatCompactNumber(snapshot.completedLast24h.length)}
        detail="The last day of settled work stays summarized so Home feels like a real day-to-day workspace dashboard."
        onToggle={() => toggleSection("last_24h")}
        title="Completed in the last 24 hours"
      >
        {snapshot.completedLast24h.slice(0, 6).map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone={getJobStatusTone(job.status)}>{job.status.replaceAll("_", " ")}</Pill>}
            detail={`${job.command ?? job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() =>
              router.push(
                job.projectId ? `/project/${encodeURIComponent(job.projectId)}` : `/(tabs)/terminal?jobId=${encodeURIComponent(job.id)}`,
              )
            }
            title={job.type.replaceAll("_", " ")}
          />
        ))}
        {!snapshot.completedLast24h.length ? (
          <NoticeCard title="No settled work yet" tone="neutral">
            Completed work will accumulate here after the first chat, CLI, build, or deploy actions settle.
          </NoticeCard>
        ) : null}
      </HomeSection>
    </Screen>
  );
}
