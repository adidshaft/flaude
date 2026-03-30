import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo } from "react";
import {
  Card,
  Divider,
  Heading,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import {
  formatCompactNumber,
  formatMoney,
  formatRelativeTime,
  summarizeJobs,
  summarizeUsage,
} from "../../src/lib/dashboard";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

const quickTabs = [
  {
    detail: "Choose the provider and continue the current task.",
    href: "/(tabs)/chat",
    label: "Chat workspace",
  },
  {
    detail: "Watch logs, reconnect to running work, or cancel safely.",
    href: "/(tabs)/runs",
    label: "Runs and logs",
  },
  {
    detail: "Check budget, token burn, and the daily stop conditions.",
    href: "/(tabs)/usage",
    label: "Usage and budget",
  },
  {
    detail: "Keys, notifications, workspace controls, and runtime posture.",
    href: "/(tabs)/more",
    label: "Controls and settings",
  },
] as const;

export default function HomeScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive();
  const fetchOverview = () => {
    if (!workspaceId) {
      throw new Error("Workspace is unavailable.");
    }
    return api.fetchOverview(workspaceId);
  };
  const { data } = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: fetchOverview,
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });

  const jobSummary = useMemo(() => summarizeJobs(data?.jobs ?? []), [data?.jobs]);
  const usage = useMemo(() => summarizeUsage(data?.usageSummary ?? null), [data?.usageSummary]);
  const projectCount = data?.projects.length ?? 0;
  const notificationCount = data?.notifications.length ?? 0;
  const visibleProjects = data?.projects.slice(0, 3) ?? [];
  const visibleNotifications = data?.notifications.slice(0, 2) ?? [];

  return (
    <Screen>
      <SectionTitle
        eyebrow="Workspace"
        title={data?.workspace.name ?? "No workspace selected"}
        detail="A mobile control room for chat, jobs, usage, and safety controls."
      />

      <Card variant="subtle">
        <InlineRow>
          <Pill tone={data?.workspace.status === "active" ? "success" : "warning"}>
            {data?.workspace.status ?? "loading"}
          </Pill>
          <Pill tone={usage.budgetState}>
            {usage.budgetState === "danger" ? "Budget blocked" : `Budget ${usage.budgetState}`}
          </Pill>
          <Pill tone={usage.tokenState}>
            {usage.tokenState === "danger" ? "Token blocked" : `Tokens ${usage.tokenState}`}
          </Pill>
        </InlineRow>
        <Heading level={1}>
          {formatCompactNumber(jobSummary.activeCount)} active jobs,{" "}
          {formatCompactNumber(projectCount)} projects
        </Heading>
        <Muted>
          {notificationCount} notifications ·{" "}
          {formatRelativeTime(data?.jobs[0]?.createdAt ?? new Date().toISOString())}
        </Muted>
        <MetricGrid>
          <MetricCard
            detail={`${formatMoney(usage.settledCostCents)} settled so far`}
            label="Forecast spend"
            tone={usage.budgetState}
            value={formatMoney(usage.forecastCostCents)}
          />
          <MetricCard
            detail={`${formatCompactNumber(usage.tokenRemaining)} tokens left`}
            label="Forecast tokens"
            tone={usage.tokenState}
            value={formatCompactNumber(usage.forecastTokens)}
          />
          <MetricCard
            detail={`${formatCompactNumber(jobSummary.completedCount)} complete, ${formatCompactNumber(jobSummary.failedCount)} failed`}
            label="Recent jobs"
            tone={jobSummary.failedCount > 0 ? "warning" : "success"}
            value={formatCompactNumber(data?.jobs.length ?? 0)}
          />
        </MetricGrid>
        <ProgressBar
          detail={`${formatMoney(usage.forecastCostCents)} of ${formatMoney(data?.usageSummary?.dailyBudgetCents ?? 0)} forecast`}
          label="Budget"
          tone={usage.budgetState}
          value={usage.budgetUsageRatio}
        />
        <ProgressBar
          detail={`${formatCompactNumber(usage.forecastTokens)} of ${formatCompactNumber(usage.tokenLimit)} forecast`}
          label="Tokens"
          tone={usage.tokenState}
          value={usage.tokenUsageRatio}
        />
      </Card>

      <Card>
        <Heading>Quick actions</Heading>
        <Muted>Keep the main surfaces reachable without a crowded button row.</Muted>
        <Divider />
        {quickTabs.map((tab) => (
          <ListRow
            key={tab.href}
            accessory={<Pill tone="primary">open</Pill>}
            detail={tab.detail}
            onPress={() => router.push(tab.href)}
            title={tab.label}
          />
        ))}
      </Card>

      <Card>
        <Heading>Projects</Heading>
        <Muted>
          Preview-ready projects stay visible here, with direct links into each workspace file tree.
        </Muted>
        <Divider />
        {visibleProjects.map((project) => (
          <ListRow
            key={project.id}
            accessory={
              <Pill tone={project.previewUrl ? "success" : "neutral"}>
                {project.previewUrl ? "preview" : project.type}
              </Pill>
            }
            detail={project.previewUrl ? `${project.type} · preview live` : project.type}
            onPress={() => router.push(`/project/${project.id}`)}
            title={project.name}
          />
        ))}
        {projectCount > visibleProjects.length ? (
          <Muted>{projectCount - visibleProjects.length} more projects stay available from chat and project detail.</Muted>
        ) : null}
        {!data?.projects.length ? (
          <Muted>No projects yet. Create one from chat or the control surface.</Muted>
        ) : null}
      </Card>

      <Card>
        <Heading>Recent jobs</Heading>
        <Muted>Latest work, sorted for quick scanning on a phone.</Muted>
        <Divider />
        {jobSummary.sorted.slice(0, 4).map((job) => (
          <ListRow
            key={job.id}
            accessory={
              <InlineRow>
                <Pill tone={jobSummary.latestJob?.id === job.id ? "primary" : "neutral"}>
                  {job.status}
                </Pill>
                <Pill
                  tone={
                    job.type === "deploy" ? "success" : job.type === "build" ? "warning" : "neutral"
                  }
                >
                  {job.type}
                </Pill>
              </InlineRow>
            }
            detail={formatRelativeTime(job.createdAt)}
            onPress={() => router.push({ pathname: "/(tabs)/runs", params: { jobId: job.id } })}
            title={job.command ?? "No command attached"}
          />
        ))}
        {!jobSummary.sorted.length ? <Muted>No queued or recent jobs.</Muted> : null}
      </Card>

      <Card>
        <Heading>Notifications</Heading>
        <Muted>
          Important workspace events arrive here and should reopen directly into the matching
          screen.
        </Muted>
        <Divider />
        {visibleNotifications.map((notification) => (
          <ListRow
            key={notification.id}
            detail={notification.body}
            onPress={() => router.push("/(tabs)/inbox")}
            title={notification.title}
          />
        ))}
        {notificationCount > visibleNotifications.length ? (
          <Muted>{notificationCount - visibleNotifications.length} more notifications are waiting in Inbox.</Muted>
        ) : null}
        {!data?.notifications.length ? <Muted>No notifications yet.</Muted> : null}
      </Card>
    </Screen>
  );
}
