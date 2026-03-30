import { useQuery } from "@tanstack/react-query";
import { Link, router } from "expo-router";
import { useMemo } from "react";
import { Text } from "react-native";
import {
  ActionButton,
  Card,
  Divider,
  InlineRow,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { formatCompactNumber, formatMoney, formatRelativeTime, summarizeJobs, summarizeUsage } from "../../src/lib/dashboard";
import { useSessionStore } from "../../src/state/session";

const quickTabs = [
  { href: "/(tabs)/chat", label: "Open chat" },
  { href: "/(tabs)/runs", label: "Watch runs" },
  { href: "/(tabs)/usage", label: "Check usage" },
  { href: "/(tabs)/more", label: "Controls" },
] as const;

export default function HomeScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const fetchOverview = () => {
    if (!workspaceId) {
      throw new Error("Workspace is unavailable.");
    }
    return api.fetchOverview(workspaceId);
  };
  const { data } = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: fetchOverview,
    queryKey: ["overview", workspaceId],
  });

  const jobSummary = useMemo(() => summarizeJobs(data?.jobs ?? []), [data?.jobs]);
  const usage = useMemo(() => summarizeUsage(data?.usageSummary ?? null), [data?.usageSummary]);
  const projectCount = data?.projects.length ?? 0;
  const notificationCount = data?.notifications.length ?? 0;

  return (
    <Screen>
      <SectionTitle
        eyebrow="Workspace"
        title={data?.workspace.name ?? "No workspace selected"}
        detail="A mobile control room for chat, jobs, usage, and safety controls."
      />

      <Card>
        <InlineRow>
          <Pill tone={data?.workspace.status === "active" ? "success" : "warning"}>{data?.workspace.status ?? "loading"}</Pill>
          <Pill tone={usage.budgetState}>{usage.budgetState === "danger" ? "Budget blocked" : `Budget ${usage.budgetState}`}</Pill>
          <Pill tone={usage.tokenState}>{usage.tokenState === "danger" ? "Token blocked" : `Tokens ${usage.tokenState}`}</Pill>
        </InlineRow>
        <Text style={{ color: "#1f1a17", fontSize: 22, fontWeight: "700" }}>
          {formatCompactNumber(jobSummary.activeCount)} active jobs, {formatCompactNumber(projectCount)} projects
        </Text>
        <Muted>
          {notificationCount} notifications · {formatRelativeTime(data?.jobs[0]?.createdAt ?? new Date().toISOString())}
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
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Quick actions</Text>
        <Muted>Jump to the main surfaces without hunting through tabs.</Muted>
        <InlineRow>
          {quickTabs.map((tab) => (
            <ActionButton key={tab.href} onPress={() => router.push(tab.href)} tone="secondary">
              {tab.label}
            </ActionButton>
          ))}
        </InlineRow>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Projects</Text>
        <Muted>Preview-ready projects stay visible here, with direct links into each workspace file tree.</Muted>
        <Divider />
        {data?.projects.map((project) => (
          <Link href={`/project/${project.id}`} key={project.id} style={{ color: "#b0522f", fontSize: 16, fontWeight: "600" }}>
            {project.name}
            {"  "}
            <Text style={{ color: "#63584d", fontWeight: "400" }}>· {project.type}</Text>
            {project.previewUrl ? <Text style={{ color: "#2e6b3b" }}> · preview live</Text> : null}
          </Link>
        ))}
        {!data?.projects.length ? <Muted>No projects yet. Create one from chat or the control surface.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Recent jobs</Text>
        <Muted>Latest work, sorted for quick scanning on a phone.</Muted>
        <Divider />
        {jobSummary.sorted.slice(0, 5).map((job) => (
          <Card key={job.id}>
            <InlineRow>
              <Pill tone={jobSummary.latestJob?.id === job.id ? "primary" : "neutral"}>{job.status}</Pill>
              <Pill tone={job.type === "deploy" ? "success" : job.type === "build" ? "warning" : "neutral"}>{job.type}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{job.command ?? "No command attached"}</Text>
            <Muted>{formatRelativeTime(job.createdAt)}</Muted>
          </Card>
        ))}
        {!jobSummary.sorted.length ? <Muted>No queued or recent jobs.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Notifications</Text>
        <Muted>Important workspace events arrive here and should reopen directly into the matching screen.</Muted>
        <Divider />
        {data?.notifications.slice(0, 3).map((notification) => (
          <Card key={notification.id}>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{notification.title}</Text>
            <Muted>{notification.body}</Muted>
          </Card>
        ))}
        {!data?.notifications.length ? <Muted>No notifications yet.</Muted> : null}
      </Card>
    </Screen>
  );
}
