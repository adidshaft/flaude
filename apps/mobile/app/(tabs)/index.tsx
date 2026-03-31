import { useMemo } from "react";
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
  Pill,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import {
  formatCompactNumber,
  formatMoney,
  formatRelativeTime,
  getJobStatusTone,
  summarizeJobs,
  summarizeUsage,
} from "../../src/lib/dashboard";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

export default function HomeScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("home");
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
  const workspaceName = data?.workspace.name ?? "Flaude";
  const workspaceStatus = data?.workspace.status ?? "active";
  const activeRun = jobSummary.sorted.find((job) => getJobStatusTone(job.status) === "warning") ?? jobSummary.latestJob;
  const notificationLead = data?.notifications[0] ?? null;
  const visibleProjects = data?.projects.slice(0, 3) ?? [];
  const budgetRemaining = formatMoney(Math.max(0, usage.budgetRemainingCents));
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
        detail="What matters now across background work, budget posture, and the next mobile-safe action."
      />

      <Card variant="subtle">
        <InlineRow>
          <Pill tone={workspaceStatus === "active" ? "success" : "warning"}>{workspaceStatus}</Pill>
          <Pill tone={jobSummary.activeCount > 0 ? "warning" : "neutral"}>
            {formatCompactNumber(jobSummary.activeCount)} active runs
          </Pill>
          <Pill tone={data?.notifications.length ? "primary" : "neutral"}>
            {formatCompactNumber(data?.notifications.length ?? 0)} recent alerts
          </Pill>
        </InlineRow>
        <Heading level={1}>{budgetRemaining} left today</Heading>
        <Muted>{homeSummary}</Muted>
        <InlineRow>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} tone="primary">
            Continue in chat
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/runs")} tone="secondary">
            Watch runs
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/usage")} tone="secondary">
            Check usage
          </ActionButton>
        </InlineRow>
      </Card>

      <MetricGrid>
        <MetricCard
          detail={`${formatMoney(usage.forecastCostCents)} forecast`}
          label="Budget"
          tone={usage.budgetState}
          value={budgetRemaining}
        />
        <MetricCard
          detail={`${formatCompactNumber(jobSummary.completedCount)} completed`}
          label="Runs"
          tone={jobSummary.activeCount > 0 ? "warning" : "success"}
          value={formatCompactNumber(jobSummary.activeCount)}
        />
        <MetricCard
          detail={`${formatCompactNumber(data?.projects.length ?? 0)} total`}
          label="Projects"
          tone="neutral"
          value={formatCompactNumber(visibleProjects.length)}
        />
      </MetricGrid>

      <Card>
        <Heading>Now</Heading>
        <Muted>Keep the primary lane obvious. Deeper detail is still one tap away.</Muted>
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
          onPress={() =>
            router.push(activeRun ? `/(tabs)/runs?jobId=${encodeURIComponent(activeRun.id)}` : "/(tabs)/runs")
          }
          title={activeRun ? "Current run" : "Runs are quiet"}
        />
        <ListRow
          accessory={
            <Pill tone={notificationLead ? "primary" : "neutral"}>
              {notificationLead ? "review" : "clear"}
            </Pill>
          }
          detail={notificationLead ? notificationLead.body : "No recent notifications in the active workspace."}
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
          onPress={() => router.push("/(tabs)/more")}
          title="Workspace scope"
        />
      </Card>
    </Screen>
  );
}
