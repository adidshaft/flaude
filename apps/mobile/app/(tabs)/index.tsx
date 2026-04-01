import { useMemo } from "react";
import { View } from "react-native";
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
  summarizeJobs,
  summarizeUsage,
} from "../../src/lib/dashboard";
import { getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";

export default function HomeScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("home");
  const workContext = useWorkContextStore((state) => getWorkspaceSelection(state.selectionsByWorkspace, workspaceId));
  const fetchOverview = () => {
    if (!workspaceId) {
      throw new Error("Workspace is unavailable.");
    }
    return api.fetchOverview(workspaceId);
  };
  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: fetchOverview,
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });

  const { data } = overviewQuery;
  const jobSummary = useMemo(() => summarizeJobs(data?.jobs ?? []), [data?.jobs]);
  const usage = useMemo(() => summarizeUsage(data?.usageSummary ?? null), [data?.usageSummary]);
  const workspaceName = data?.workspace.name ?? "Flaude";
  const workspaceStatus = data?.workspace.status ?? "active";
  const activeRun = jobSummary.sorted.find((job) => getJobStatusTone(job.status) === "warning") ?? jobSummary.latestJob;
  const notificationLead = data?.notifications[0] ?? null;
  const visibleProjects = data?.projects.slice(0, 3) ?? [];
  const currentProject =
    data?.projects.find((project) => project.id === workContext.projectId) ??
    data?.projects[0] ??
    null;
  const currentProjectSummary = currentProject ? getProjectSurfaceSummary(currentProject) : null;
  const budgetRemaining = formatMoney(Math.max(0, usage.budgetRemainingCents));
  const forecastCost = formatMoney(Math.max(usage.forecastCostCents, 0));
  const tokenRemaining = formatCompactNumber(Math.max(usage.tokenRemaining, 0));
  const notificationCount = data?.notifications.length ?? 0;
  const homeSummary = activeRun
    ? `Current focus: ${activeRun.type.replaceAll("_", " ")} ${activeRun.status.replaceAll("_", " ")} ${formatRelativeTime(activeRun.createdAt)}.`
    : notificationLead
      ? `Latest alert: ${notificationLead.title}.`
      : "No active background work right now.";

  return (
    <Screen>
      <SectionTitle
        eyebrow="Home"
        title={workspaceName}
        detail="A calm snapshot of background work, spend posture, and the next safe mobile action."
      />

      <WorkContextCard
        actions={
          <>
            <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="primary">
              Chat
            </ActionButton>
            <ActionButton onPress={() => router.push("/(tabs)/terminal")} size="compact" tone="secondary">
              Terminal
            </ActionButton>
            <ActionButton onPress={() => router.push("/(tabs)/projects")} size="compact" tone="secondary">
              Projects
            </ActionButton>
          </>
        }
        detail="The current workspace, project, and live work lane stay visible before you jump deeper into the app."
        items={[
          {
            detail: workspaceId ?? "Sign in again or switch from More.",
            label: "Workspace",
            statusLabel: workspaceStatus,
            statusTone: workspaceStatus === "active" ? "success" : "warning",
            value: workspaceName,
          },
          {
            detail: currentProject
              ? currentProjectSummary?.detail ?? "Project selected"
              : "Choose a project from the Projects tab when you want a tighter work scope.",
            label: "Project",
            statusLabel: currentProject ? "active" : "open projects",
            statusTone: currentProject ? "primary" : "neutral",
            value: currentProject?.name ?? "Workspace-wide",
          },
          {
            detail: activeRun
              ? `${activeRun.command ?? activeRun.type.replaceAll("_", " ")} · ${formatRelativeTime(activeRun.createdAt)}`
              : "No run is active right now.",
            label: "Terminal",
            statusLabel: activeRun ? activeRun.status.replaceAll("_", " ") : "quiet",
            statusTone: activeRun ? getJobStatusTone(activeRun.status) : "neutral",
            value: activeRun ? "Watch active work" : "Idle",
          },
        ]}
        title="Current context"
      />

      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Sign in again or switch to a workspace from More before using chat, runs, or usage.
        </NoticeCard>
      ) : null}
      {overviewQuery.error instanceof Error ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => void overviewQuery.refetch()} size="compact" tone="secondary">
              Retry home
            </ActionButton>
          }
          title="Home unavailable"
          tone="danger"
        >
          {overviewQuery.error.message}
        </NoticeCard>
      ) : null}
      {!data && overviewQuery.isLoading ? (
        <NoticeCard title="Loading workspace" tone="primary">
          Pulling the latest run, usage, project, and inbox summary for this workspace.
        </NoticeCard>
      ) : null}

      <Card variant="subtle">
        <InlineRow>
          <Pill tone={workspaceStatus === "active" ? "success" : "warning"}>{workspaceStatus}</Pill>
          <Pill tone={jobSummary.activeCount > 0 ? "warning" : "neutral"}>
            {formatCompactNumber(jobSummary.activeCount)} active runs
          </Pill>
          {data && !screenActive ? <Pill tone="neutral">paused</Pill> : null}
          {data && !jobSummary.activeCount && notificationCount === 0 ? <Pill tone="neutral">quiet</Pill> : null}
          {notificationCount ? (
            <Pill tone="primary">{formatCompactNumber(notificationCount)} alerts</Pill>
          ) : null}
        </InlineRow>

        <View style={{ gap: 6 }}>
          <Heading level={1}>{budgetRemaining} left today</Heading>
          <Muted>{homeSummary}</Muted>
        </View>

        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(usage.forecastTokens)} forecast tokens`}
            label="Forecast"
            tone={usage.budgetState}
            value={forecastCost}
          />
          <MetricCard
            detail={`${formatCompactNumber(jobSummary.completedCount)} completed`}
            label="Runs"
            tone={jobSummary.activeCount > 0 ? "warning" : "success"}
            value={formatCompactNumber(jobSummary.activeCount)}
          />
          <MetricCard
            detail={`${forecastCost} forecast spend`}
            label="Tokens left"
            tone={usage.tokenState}
            value={tokenRemaining}
          />
        </MetricGrid>

        <InlineRow>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} tone="primary">
            Continue in chat
          </ActionButton>
          <ActionButton onPress={() => router.push(activeRun ? `/(tabs)/terminal?jobId=${encodeURIComponent(activeRun.id)}` : "/(tabs)/terminal")} tone="secondary">
            Open terminal
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/usage")} tone="secondary">
            Usage
          </ActionButton>
        </InlineRow>
      </Card>

      <Card>
        <Heading>What needs you</Heading>
        <Muted>Open the lane that is active right now. The rest can wait until you want more detail.</Muted>
        <Divider />
        <ListRow
          accessory={
            <Pill tone={activeRun ? getJobStatusTone(activeRun.status) : "neutral"}>
              {activeRun ? activeRun.status.replaceAll("_", " ") : "quiet"}
            </Pill>
          }
          detail={
            activeRun
              ? `${activeRun.command ?? activeRun.type.replaceAll("_", " ")} · ${formatRelativeTime(activeRun.createdAt)}`
              : "No queued or running work. Start from chat or runs when you are ready."
          }
          leading={<Pill tone={activeRun ? "warning" : "neutral"}>{activeRun ? "run" : "idle"}</Pill>}
          onPress={() =>
            router.push(activeRun ? `/(tabs)/terminal?jobId=${encodeURIComponent(activeRun.id)}` : "/(tabs)/terminal")
          }
          title={activeRun ? "Current terminal work" : "Terminal is quiet"}
        />
        <ListRow
          accessory={
            <Pill tone={notificationLead ? "primary" : "neutral"}>
              {notificationLead ? "review" : "clear"}
            </Pill>
          }
          detail={notificationLead ? notificationLead.body : "No recent notifications in the active workspace."}
          leading={<Pill tone={notificationLead ? "primary" : "neutral"}>inbox</Pill>}
          onPress={() => router.push("/(tabs)/inbox")}
          title={notificationLead ? notificationLead.title : "Inbox"}
        />
        <ListRow
          accessory={<Pill tone="neutral">{formatCompactNumber(data?.projects.length ?? 0)}</Pill>}
          detail={
            visibleProjects.length
              ? visibleProjects.map((project) => project.name).join(" · ")
              : "Projects appear here once workspaces start producing files or previews."
          }
          leading={<Pill tone="neutral">scope</Pill>}
          onPress={() => router.push("/(tabs)/projects")}
          title="Workspace scope"
        />
      </Card>

      {visibleProjects.length ? (
        <Card>
          <Heading>Recent projects</Heading>
          <Muted>Jump straight into the projects that are already moving.</Muted>
          <Divider />
          {visibleProjects.map((project) => (
            <ListRow
              key={project.id}
              accessory={
                <Pill tone={getProjectSurfaceSummary(project).statusTone}>
                  {getProjectSurfaceSummary(project).statusLabel}
                </Pill>
              }
              detail={getProjectSurfaceSummary(project).detail}
              onPress={() => router.push(`/project/${encodeURIComponent(project.id)}`)}
              title={project.name}
            />
          ))}
          <ActionButton onPress={() => router.push("/(tabs)/projects")} tone="secondary">
            Open projects
          </ActionButton>
        </Card>
      ) : null}
    </Screen>
  );
}
