import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActionButton,
  Card,
  Divider,
  Heading,
  HeadingText,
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
  const [detailLane, setDetailLane] = useState<"jobs" | "notifications" | "projects">("projects");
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
  const visibleProjects = data?.projects.slice(0, 4) ?? [];
  const visibleNotifications = data?.notifications.slice(0, 4) ?? [];
  const visibleJobs = jobSummary.sorted.slice(0, 4);

  const laneSummary =
    detailLane === "projects"
      ? {
          detail: "Project files and previews.",
          empty: "No projects yet. Create one from chat or the control surface.",
          hint:
            projectCount > visibleProjects.length
              ? `${projectCount - visibleProjects.length} more projects stay available deeper in the workspace.`
              : null,
          title: "Projects",
        }
      : detailLane === "jobs"
        ? {
            detail: "Recent work and current run state.",
            empty: "No queued or recent jobs.",
            hint: null,
            title: "Recent activity",
          }
        : {
            detail: "Attention-worthy events.",
            empty: "No notifications yet.",
            hint:
              notificationCount > visibleNotifications.length
                ? `${notificationCount - visibleNotifications.length} more notifications are waiting in Inbox.`
                : null,
            title: "Notifications",
          };

  return (
    <Screen>
      <SectionTitle
        eyebrow="Workspace"
        title={data?.workspace.name ?? "No workspace selected"}
        detail="A quiet mobile control room for chat, jobs, usage, and safety."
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
          {formatCompactNumber(jobSummary.activeCount)} active jobs, {formatCompactNumber(projectCount)} projects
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
      </Card>

      <Card compact>
        <Heading>Quick actions</Heading>
        <Muted>Open the next surface directly instead of navigating through every panel.</Muted>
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
        <InlineRow>
          <HeadingText>{laneSummary.title}</HeadingText>
          <Pill tone="neutral">
            {detailLane === "projects"
              ? `${projectCount} total`
              : detailLane === "jobs"
                ? `${jobSummary.sorted.length} recent`
                : `${notificationCount} unread + recent`}
          </Pill>
        </InlineRow>
        <Muted>{laneSummary.detail}</Muted>
        <InlineRow>
          <ActionButton
            onPress={() => setDetailLane("projects")}
            size="compact"
            tone={detailLane === "projects" ? "primary" : "secondary"}
          >
            Projects
          </ActionButton>
          <ActionButton
            onPress={() => setDetailLane("jobs")}
            size="compact"
            tone={detailLane === "jobs" ? "primary" : "secondary"}
          >
            Activity
          </ActionButton>
          <ActionButton
            onPress={() => setDetailLane("notifications")}
            size="compact"
            tone={detailLane === "notifications" ? "primary" : "secondary"}
          >
            Notifications
          </ActionButton>
        </InlineRow>
        <Divider />

        {detailLane === "projects"
          ? visibleProjects.map((project) => (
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
            ))
          : null}

        {detailLane === "jobs"
          ? visibleJobs.map((job) => (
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
            ))
          : null}

        {detailLane === "notifications"
          ? visibleNotifications.map((notification) => (
              <ListRow
                key={notification.id}
                detail={notification.body}
                onPress={() => router.push("/(tabs)/inbox")}
                title={notification.title}
              />
            ))
          : null}

        {((detailLane === "projects" && !visibleProjects.length) ||
          (detailLane === "jobs" && !visibleJobs.length) ||
          (detailLane === "notifications" && !visibleNotifications.length)) ? (
          <Muted>{laneSummary.empty}</Muted>
        ) : null}
        {laneSummary.hint ? <Muted>{laneSummary.hint}</Muted> : null}
        {detailLane === "notifications" ? (
          <ActionButton onPress={() => router.push("/(tabs)/inbox")} size="compact" tone="secondary">
            Open inbox
          </ActionButton>
        ) : null}
        {detailLane === "jobs" ? (
          <ActionButton onPress={() => router.push("/(tabs)/runs")} size="compact" tone="secondary">
            Open runs
          </ActionButton>
        ) : null}
      </Card>
    </Screen>
  );
}
