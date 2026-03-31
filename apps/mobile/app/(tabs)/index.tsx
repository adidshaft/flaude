import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { useMemo, useState } from "react";
import { ActionButton, Muted, Screen, useThemeStyles } from "../../src/components/primitives";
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
  const { tokens } = useThemeStyles();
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
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 48, justifyContent: "space-between" }}>
        {/* Top: Minimal Brand & Status */}
        <View style={{ gap: 12 }}>
          <Text
            style={{
              color: tokens.text,
              fontSize: 48,
              fontWeight: "800",
              letterSpacing: -1,
              lineHeight: 52,
            }}
          >
            {data?.workspace.name ?? "Flaude"}
          </Text>
          <Muted>Ready.</Muted>
        </View>

        {/* Center: Essential Metrics (No Cards) */}
        <View style={{ gap: 24, paddingVertical: 40 }}>
          <View style={{ gap: 4 }}>
             <Muted>Compute balance</Muted>
             <Text style={{ color: tokens.text, fontSize: 24, fontWeight: "600", fontFamily: "System" }}>
                {formatMoney(Math.max(0, (data?.usageSummary?.dailyBudgetCents ?? 0) - usage.forecastCostCents))} remaining
             </Text>
          </View>
          <View style={{ gap: 4 }}>
             <Muted>Active systems</Muted>
             <Text style={{ color: tokens.text, fontSize: 24, fontWeight: "600", fontFamily: "System" }}>
                {jobSummary.activeCount} runs, {projectCount} scopes
             </Text>
          </View>
        </View>

        {/* Bottom: Massive Contextual Entry Point */}
        <View style={{ gap: 16, paddingBottom: 16 }}>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} tone="primary">
             Start Session
          </ActionButton>

          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 }}>
             <Muted>
                <Text onPress={() => router.push("/(tabs)/runs")}>View logs {jobSummary.activeCount > 0 ? `(${jobSummary.activeCount})` : ''}</Text>
             </Muted>
             <Muted>
                <Text onPress={() => router.push("/(tabs)/more")}>Settings</Text>
             </Muted>
          </View>
        </View>
      </View>
    </Screen>
  );
}
