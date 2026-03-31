import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActionButton,
  BottomCardModal,
  Card,
  Field,
  Heading,
  InlineRow,
  Label,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  NoticeCard,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { formatCompactNumber, formatMoney, formatRelativeTime } from "../../src/lib/dashboard";
import {
  getActivationProviderLabel,
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getExecutionRuntimeDescription,
  getRiskEventAcknowledgementLabel,
  getRiskEventStatusLabel,
  getRiskEventStatusTone,
} from "../../src/lib/execution-posture";
import {
  getInboxNotificationActionLabel,
  getInboxNotificationContextLabel,
  getInboxNotificationSummary,
  getInboxNotificationTone,
  sortInboxNotifications,
} from "../../src/lib/inbox";
import { normalizeNotificationRegistrationState } from "../../src/lib/notification-registration";
import { resolveNotificationRoute } from "../../src/lib/notification-routing";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderAvailabilityTone,
  getProviderCredentialSourceLabel,
  getProviderRolloutLabel,
  getRuntimeModeLabel,
  summarizeProviderCatalog,
} from "../../src/lib/provider-readiness";
import {
  assessStartupTiming,
  buildStartupDiagnosticsSnapshot,
  useStartupMetricsStore,
} from "../../src/lib/startup-metrics";
import { useScreenActive } from "../../src/lib/use-screen-active";
import {
  buildUsageHeadline,
  buildUsageSettlementSummary,
  calculateUsageProgress,
  describeUsageSettlement,
  formatCurrencyCents,
  getThresholdTone,
  sortBreakdownRows,
} from "../../src/lib/usage";
import { useSessionStore } from "../../src/state/session";
import { useThemeStore } from "../../src/theme/store";

type MorePanel = "archive" | "inbox" | "projects" | "settings" | "usage";

function labelForThemeMode(mode: "cypherpunk" | "dark" | "light") {
  switch (mode) {
    case "light":
      return "Light";
    case "dark":
      return "Dark";
    case "cypherpunk":
      return "Cypherpunk";
    default:
      return mode;
  }
}

function toneForRegistrationStatus(
  status: string,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  switch (status) {
    case "registered":
      return "success";
    case "syncing":
      return "primary";
    case "revoked":
      return "warning";
    case "mismatch":
    case "failed":
    case "permission_denied":
      return "danger";
    default:
      return "neutral";
  }
}

function toneForSeverity(
  severity: string,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  const normalized = severity.toLowerCase();
  if (normalized.includes("critical") || normalized.includes("high")) {
    return "danger";
  }
  if (normalized.includes("medium") || normalized.includes("warn")) {
    return "warning";
  }
  return "neutral";
}

export default function MoreScreen() {
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("more");
  const clearSession = useSessionStore((state) => state.clearSession);
  const notificationRegistration = useSessionStore((state) => state.notificationRegistration);
  const setCurrentWorkspaceId = useSessionStore((state) => state.setCurrentWorkspaceId);
  const deviceId = useSessionStore((state) => state.deviceId);
  const requestNotificationRegistrationSync = useSessionStore((state) => state.requestNotificationRegistrationSync);
  const setNotificationRegistration = useSessionStore((state) => state.setNotificationRegistration);
  const setUser = useSessionStore((state) => state.setUser);
  const themeMode = useThemeStore((state) => state.mode);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);

  const [openPanel, setOpenPanel] = useState<MorePanel | null>(null);
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [providerLabel, setProviderLabel] = useState("Workspace OpenAI Key");
  const [providerId, setProviderId] = useState("openai");
  const [providerSecret, setProviderSecret] = useState("");
  const [providerActionKeyId, setProviderActionKeyId] = useState<string | null>(null);
  const [providerActionMessage, setProviderActionMessage] = useState<string | null>(null);
  const [workspaceBudgetCents, setWorkspaceBudgetCents] = useState("");
  const [workspaceTokenLimit, setWorkspaceTokenLimit] = useState("");
  const [workspaceStatus, setWorkspaceStatus] = useState<"active" | "suspended">("active");
  const [stepUpMessage, setStepUpMessage] = useState<string | null>(null);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [savingControls, setSavingControls] = useState(false);
  const [riskResolutionNote, setRiskResolutionNote] = useState("");
  const [selectedRiskEventId, setSelectedRiskEventId] = useState<string | null>(null);
  const [riskActionMessage, setRiskActionMessage] = useState<string | null>(null);
  const [riskActionInFlight, setRiskActionInFlight] = useState(false);

  const meQuery = useQuery({
    enabled: screenActive,
    queryFn: () => api.fetchMe(),
    queryKey: ["me"],
    staleTime: 30_000,
  });
  const healthQuery = useQuery({
    enabled: screenActive,
    queryFn: () => api.fetchHealth(),
    queryKey: ["health"],
    retry: false,
    staleTime: 30_000,
  });
  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });
  const usageQuery = useQuery({
    enabled: screenActive && openPanel === "usage" && Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
  });
  const notificationsQuery = useQuery({
    enabled: screenActive && (openPanel === "inbox" || openPanel === "archive") && Boolean(workspaceId),
    queryFn: () => api.fetchNotifications(workspaceId),
    queryKey: ["notifications", workspaceId],
    staleTime: 30_000,
  });
  const jobsQuery = useQuery({
    enabled: screenActive && openPanel === "archive" && Boolean(workspaceId),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 25 }),
    queryKey: ["jobs", workspaceId],
    staleTime: 30_000,
  });
  const adminWorkspaceQuery = useQuery({
    enabled: screenActive && openPanel === "settings" && Boolean(workspaceId),
    queryFn: () => api.fetchAdminWorkspace(workspaceId!),
    queryKey: ["adminWorkspace", workspaceId],
    retry: false,
    staleTime: 30_000,
  });
  const providerCatalogQuery = useQuery({
    enabled: screenActive && openPanel === "settings" && Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 30_000,
  });
  const providerKeysQuery = useQuery({
    enabled: screenActive && openPanel === "settings" && Boolean(workspaceId),
    queryFn: () => api.fetchProviderKeys(workspaceId!),
    queryKey: ["providerKeys", workspaceId],
    staleTime: 30_000,
  });
  const notificationDevicesQuery = useQuery({
    enabled: screenActive && openPanel === "settings" && Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
    staleTime: 30_000,
  });
  const riskEventsQuery = useQuery({
    enabled: screenActive && openPanel === "settings" && Boolean(workspaceId),
    queryFn: () => api.fetchRiskEvents(workspaceId!, 10, "all"),
    queryKey: ["riskEvents", workspaceId, "all"],
    staleTime: 30_000,
  });
  const runtimePostureQuery = useQuery({
    enabled: screenActive && openPanel === "settings" && Boolean(workspaceId),
    queryFn: () => api.fetchAdminRuntimePosture(workspaceId!),
    queryKey: ["adminRuntimePosture", workspaceId],
    retry: false,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!adminWorkspaceQuery.data?.workspace) {
      return;
    }

    setWorkspaceBudgetCents(String(adminWorkspaceQuery.data.workspace.dailyBudgetCents));
    setWorkspaceTokenLimit(String(adminWorkspaceQuery.data.workspace.dailyTokenLimit));
    setWorkspaceStatus(adminWorkspaceQuery.data.workspace.status);
  }, [adminWorkspaceQuery.data?.workspace]);

  const currentWorkspace =
    meQuery.data?.workspaces.find((workspace) => workspace.id === workspaceId) ?? null;
  const otherWorkspaces = useMemo(
    () => (meQuery.data?.workspaces ?? []).filter((workspace) => workspace.id !== workspaceId),
    [meQuery.data?.workspaces, workspaceId],
  );
  const usageProgress = useMemo(
    () => calculateUsageProgress(usageQuery.data?.summary ?? null),
    [usageQuery.data?.summary],
  );
  const usageBreakdown = useMemo(
    () => sortBreakdownRows(usageQuery.data?.breakdown ?? []).slice(0, 5),
    [usageQuery.data?.breakdown],
  );
  const usageHeadline = buildUsageHeadline(usageQuery.data?.summary ?? null, usageQuery.data?.thresholds ?? null);
  const usageSettlementSummary = buildUsageSettlementSummary(usageQuery.data?.reconciliation ?? null);
  const usageSettlementDetail = describeUsageSettlement(usageQuery.data?.summary ?? null, usageQuery.data?.reconciliation ?? null);
  const notifications = useMemo(
    () => sortInboxNotifications(notificationsQuery.data?.notifications ?? []),
    [notificationsQuery.data?.notifications],
  );
  const unreadNotifications = notifications.filter((notification) => !notification.readAt);
  const readNotifications = notifications.filter((notification) => Boolean(notification.readAt));
  const archivedJobs = (jobsQuery.data?.jobs ?? []).filter((job) => job.status !== "queued" && job.status !== "running" && job.status !== "canceling" && job.status !== "awaiting_input");
  const providerCatalog = providerCatalogQuery.data?.providers ?? [];
  const providerKeys = providerKeysQuery.data?.providerKeys ?? [];
  const providerRolloutSummary = summarizeProviderCatalog(providerCatalog);
  const notificationDevices = notificationDevicesQuery.data?.devices ?? [];
  const currentDeviceRecord = notificationDevices.find((device) => device.deviceId === deviceId) ?? null;
  const effectiveNotificationRegistration = normalizeNotificationRegistrationState({
    currentDevice: currentDeviceRecord,
    localState: notificationRegistration,
  });
  const riskEvents = riskEventsQuery.data?.riskEvents ?? [];
  const selectedRiskEvent =
    riskEvents.find((event) => event.id === selectedRiskEventId) ?? riskEvents[0] ?? null;
  const startupAppStartedAt = useStartupMetricsStore((state) => state.appStartedAt);
  const startupMarks = useStartupMetricsStore((state) => state.marks);
  const startupScreens = useStartupMetricsStore((state) => state.screens);
  const startupDiagnostics = useMemo(
    () =>
      buildStartupDiagnosticsSnapshot({
        appStartedAt: startupAppStartedAt,
        marks: startupMarks,
        screens: startupScreens,
      }),
    [startupAppStartedAt, startupMarks, startupScreens],
  );
  const startupReadyAssessment = assessStartupTiming("startup_ready", startupDiagnostics.startupReadyMs);
  const tabsMountedAssessment = assessStartupTiming("tabs_mounted", startupDiagnostics.tabsMountedMs);

  useEffect(() => {
    if (!riskEvents.length) {
      setSelectedRiskEventId(null);
      setRiskResolutionNote("");
      return;
    }

    if (!selectedRiskEventId || !riskEvents.some((event) => event.id === selectedRiskEventId)) {
      setSelectedRiskEventId(riskEvents[0].id);
      setRiskResolutionNote(riskEvents[0].resolutionNote ?? "");
    }
  }, [riskEvents, selectedRiskEventId]);

  async function performStepUp() {
    setStepUpMessage(null);

    try {
      await api.stepUp(stepUpPassword);
      setStepUpPassword("");
      setStepUpMessage("Sensitive actions are unlocked for a short window.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        workspaceId ? queryClient.invalidateQueries({ queryKey: ["adminWorkspace", workspaceId] }) : Promise.resolve(),
        workspaceId ? queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] }) : Promise.resolve(),
      ]);
    } catch (error) {
      setStepUpMessage(error instanceof Error ? error.message : "Step-up failed.");
    }
  }

  async function saveProviderKey() {
    if (!workspaceId || providerActionKeyId) {
      return;
    }

    setProviderActionKeyId("save");
    setProviderActionMessage(null);

    try {
      await api.saveProviderKey(workspaceId, {
        label: providerLabel,
        providerId,
        secret: providerSecret,
      });
      setProviderSecret("");
      setProviderActionMessage("Provider key saved into the current workspace.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["providerKeys", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["providerCatalog", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] }),
      ]);
    } catch (error) {
      setProviderActionMessage(error instanceof Error ? error.message : "Provider key update failed.");
    } finally {
      setProviderActionKeyId(null);
    }
  }

  async function revokeProviderKey(providerKeyId: string) {
    if (!workspaceId || providerActionKeyId) {
      return;
    }

    setProviderActionKeyId(providerKeyId);
    setProviderActionMessage(null);

    try {
      const response = await api.revokeProviderKey(providerKeyId);
      setProviderActionMessage(`${getActivationProviderLabel(response.providerKey.providerId as "openai" | "anthropic" | "gemini")} key revoked.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["providerKeys", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["providerCatalog", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] }),
      ]);
    } catch (error) {
      setProviderActionMessage(error instanceof Error ? error.message : "Provider key revoke failed.");
    } finally {
      setProviderActionKeyId(null);
    }
  }

  async function saveWorkspaceControls() {
    if (!workspaceId || savingControls) {
      return;
    }

    setSavingControls(true);
    setAdminMessage(null);

    try {
      await api.updateWorkspaceControls(workspaceId, {
        dailyBudgetCents: Number(workspaceBudgetCents),
        dailyTokenLimit: Number(workspaceTokenLimit),
        status: workspaceStatus,
      });
      setAdminMessage("Workspace controls updated.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["adminWorkspace", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["usage", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["riskEvents", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] }),
      ]);
    } catch (error) {
      setAdminMessage(error instanceof Error ? error.message : "Workspace control update failed.");
    } finally {
      setSavingControls(false);
    }
  }

  async function signOut() {
    await Promise.all([
      api.logout().catch(() => undefined),
      api.revokeCurrentNotificationDevice().catch(() => undefined),
    ]);
    await clearSession("Signed out on this device.");
    setCurrentWorkspaceId(null);
    setNotificationRegistration({
      message: null,
      status: "idle",
      tokenHint: null,
    });
    setUser(null);
    queryClient.clear();
    router.replace("/sign-in");
  }

  async function switchWorkspace(nextWorkspaceId: string) {
    if (!nextWorkspaceId || nextWorkspaceId === workspaceId) {
      return;
    }

    setCurrentWorkspaceId(nextWorkspaceId);
    setAdminMessage("Switched workspace. Clearing stale project, run, usage, and provider state for this device.");
    setNotificationRegistration({
      message: "Syncing this device with the selected workspace.",
      status: "syncing",
      tokenHint: null,
    });
    requestNotificationRegistrationSync();
    queryClient.removeQueries({
      predicate: (query) =>
        [
          "adminRuntimePosture",
          "adminWorkspace",
          "job",
          "job-events",
          "jobs",
          "notificationDeliveries",
          "notifications",
          "overview",
          "project",
          "project-file",
          "providerCatalog",
          "providerKeys",
          "riskEvents",
          "usage",
        ].includes(String(query.queryKey[0] ?? "")),
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me"] }),
      queryClient.invalidateQueries({ queryKey: ["notificationDevices"] }),
      queryClient.invalidateQueries({ queryKey: ["health"] }),
    ]);
    router.replace("/(tabs)");
  }

  async function disconnectCurrentDevice() {
    await api.revokeCurrentNotificationDevice();
    setNotificationRegistration({
      message: "Notification registration for this device was removed.",
      status: "revoked",
      tokenHint: null,
    });
    await queryClient.invalidateQueries({ queryKey: ["notificationDevices"] });
  }

  async function retryCurrentDeviceRegistration() {
    requestNotificationRegistrationSync();
    await queryClient.invalidateQueries({ queryKey: ["notificationDevices"] });
  }

  async function acknowledgeSelectedRiskEvent() {
    if (!workspaceId || !selectedRiskEvent || riskActionInFlight) {
      return;
    }

    setRiskActionMessage(null);
    setRiskActionInFlight(true);

    try {
      await api.acknowledgeRiskEvent(selectedRiskEvent.id, {
        resolutionNote: riskResolutionNote.trim() || undefined,
      });
      setRiskActionMessage("Risk event acknowledged.");
      setRiskResolutionNote("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["riskEvents", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminWorkspace", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] }),
      ]);
    } catch (error) {
      setRiskActionMessage(error instanceof Error ? error.message : "Risk acknowledgment failed.");
    } finally {
      setRiskActionInFlight(false);
    }
  }

  async function resolveSelectedRiskEvent() {
    if (!workspaceId || !selectedRiskEvent || riskActionInFlight) {
      return;
    }

    setRiskActionMessage(null);
    setRiskActionInFlight(true);

    try {
      await api.resolveRiskEvent(selectedRiskEvent.id, {
        resolutionNote: riskResolutionNote.trim() || undefined,
      });
      setRiskActionMessage("Risk event resolved.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["riskEvents", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminWorkspace", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] }),
      ]);
    } catch (error) {
      setRiskActionMessage(error instanceof Error ? error.message : "Risk resolution failed.");
    } finally {
      setRiskActionInFlight(false);
    }
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="More"
        title="Controls and context"
        detail="Keep the root quiet. Open one bottom-card lane for projects, usage, inbox, archive, or settings."
      />

      <Card variant="subtle">
        <InlineRow>
          <Pill tone={currentWorkspace?.status === "active" ? "success" : "warning"}>
            {currentWorkspace?.status ?? "no workspace"}
          </Pill>
          <Pill tone="primary">{meQuery.data?.user.role ?? "user"}</Pill>
          <Pill tone={healthQuery.data?.runtimeMode === "live" ? "success" : "warning"}>
            {getRuntimeModeLabel(healthQuery.data?.runtimeMode ?? "mock")}
          </Pill>
        </InlineRow>
        <Heading level={1}>{currentWorkspace?.name ?? "No workspace selected"}</Heading>
        <Muted>{meQuery.data?.user.email ?? "Signed in"}</Muted>
        <Muted>{getExecutionRuntimeDescription(healthQuery.data ?? null)}</Muted>
        <MetricGrid>
          <MetricCard
            label="Projects"
            tone="neutral"
            value={formatCompactNumber(overviewQuery.data?.projects.length ?? 0)}
          />
          <MetricCard
            label="Unread"
            tone={(overviewQuery.data?.notifications.length ?? 0) > 0 ? "warning" : "success"}
            value={formatCompactNumber(overviewQuery.data?.notifications.length ?? 0)}
          />
          <MetricCard
            label="Execution"
            tone={getExecutionPostureTone(healthQuery.data?.execution)}
            value={getExecutionPostureLabel(healthQuery.data?.execution)}
          />
        </MetricGrid>
      </Card>

      <Card compact>
        <Heading>Open a lane</Heading>
        <Muted>Each lane is scoped for one job so the first screenful stays readable on a phone.</Muted>
        <ListRow
          accessory={<Pill tone="neutral">{overviewQuery.data?.projects.length ?? 0}</Pill>}
          detail="Project list, preview readiness, and the fastest open path."
          onPress={() => setOpenPanel("projects")}
          title="Projects"
        />
        <ListRow
          accessory={<Pill tone="warning">{overviewQuery.data?.usageSummary ? formatMoney(overviewQuery.data.usageSummary.settledCostCents) : "$0.00"}</Pill>}
          detail="Budget posture, settled spend, pending estimates, and category truth."
          onPress={() => setOpenPanel("usage")}
          title="Usage & billing"
        />
        <ListRow
          accessory={<Pill tone={(overviewQuery.data?.notifications.length ?? 0) > 0 ? "primary" : "neutral"}>{overviewQuery.data?.notifications.length ?? 0}</Pill>}
          detail="Unread alerts with the safest reopen path."
          onPress={() => setOpenPanel("inbox")}
          title="Inbox"
        />
        <ListRow
          accessory={<Pill tone="neutral">{formatCompactNumber(overviewQuery.data?.jobs.length ?? 0)}</Pill>}
          detail="Finished work and read alerts kept as durable receipts."
          onPress={() => setOpenPanel("archive")}
          title="Archive"
        />
        <ListRow
          accessory={<Pill tone={toneForRegistrationStatus(effectiveNotificationRegistration.status)}>{effectiveNotificationRegistration.status}</Pill>}
          detail="Workspace access, providers, device posture, security, and account."
          onPress={() => setOpenPanel("settings")}
          title="Settings"
        />
      </Card>

      <BottomCardModal
        visible={openPanel === "projects"}
        onClose={() => setOpenPanel(null)}
        title="Projects"
        detail="Project detail is still where deeper build and preview actions live. This lane is the quick mobile index."
        actions={
          <InlineRow>
            <ActionButton onPress={() => setOpenPanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
      >
        {!overviewQuery.data?.projects.length ? (
          <NoticeCard title="No projects yet" tone="neutral">
            Create the first project from Home before using the mobile project index.
          </NoticeCard>
        ) : null}
        {overviewQuery.data?.projects.map((project) => (
          <ListRow
            key={project.id}
            accessory={<Pill tone={project.previewUrl ? "success" : "neutral"}>{project.previewUrl ? "preview ready" : project.type}</Pill>}
            detail={`${project.type}${project.previewUrl ? " · preview ready" : " · no preview yet"}`}
            onPress={() => {
              setOpenPanel(null);
              router.push(`/project/${project.id}` as never);
            }}
            title={project.name}
          />
        ))}
      </BottomCardModal>

      <BottomCardModal
        visible={openPanel === "usage"}
        onClose={() => setOpenPanel(null)}
        title="Usage & billing"
        detail="Settled spend, pending estimates, and drift stay separate so the mobile view reads like financial truth."
        actions={
          <InlineRow>
            <ActionButton onPress={() => setOpenPanel(null)} tone="secondary">
              Done
            </ActionButton>
            <ActionButton onPress={() => void usageQuery.refetch()} tone="secondary">
              Refresh
            </ActionButton>
          </InlineRow>
        }
      >
        {usageQuery.isLoading ? (
          <NoticeCard title="Loading usage" tone="primary">
            Pulling settled and estimated usage for this workspace.
          </NoticeCard>
        ) : null}
        {usageQuery.error instanceof Error ? (
          <NoticeCard title="Usage unavailable" tone="danger">
            {usageQuery.error.message}
          </NoticeCard>
        ) : null}
        {usageQuery.data ? (
          <>
            <Card compact variant="subtle">
              <InlineRow>
                <Pill tone={getThresholdTone(usageQuery.data.thresholds.budgetState)}>
                  Budget {usageQuery.data.thresholds.budgetState}
                </Pill>
                <Pill tone={getThresholdTone(usageQuery.data.thresholds.tokenState)}>
                  Tokens {usageQuery.data.thresholds.tokenState}
                </Pill>
              </InlineRow>
              <Heading level={1}>{formatCurrencyCents(usageQuery.data.summary?.settledCostCents ?? 0)} settled</Heading>
              <Muted>{usageHeadline}</Muted>
              <Muted>{usageSettlementSummary}</Muted>
              <Muted>{usageSettlementDetail}</Muted>
            </Card>
            <ProgressBar
              detail={`${formatCurrencyCents(usageQuery.data.summary?.settledCostCents ?? 0)} of ${formatCurrencyCents(usageQuery.data.summary?.dailyBudgetCents ?? 0)} budget used`}
              label="Daily budget"
              tone={getThresholdTone(usageQuery.data.thresholds.budgetState)}
              value={usageProgress.budgetRatio}
            />
            <ProgressBar
              detail={`${formatCompactNumber(usageQuery.data.summary?.settledTokens ?? 0)} of ${formatCompactNumber(usageQuery.data.summary?.dailyTokenLimit ?? 0)} tokens used`}
              label="Daily tokens"
              tone={getThresholdTone(usageQuery.data.thresholds.tokenState)}
              value={usageProgress.tokenRatio}
            />
            <MetricGrid>
              <MetricCard
                label="Pending estimates"
                tone={(usageQuery.data.reconciliation.pendingEstimatedCostCents ?? 0) > 0 ? "warning" : "success"}
                value={formatCurrencyCents(usageQuery.data.reconciliation.pendingEstimatedCostCents ?? 0)}
              />
              <MetricCard
                label="Pending entries"
                tone={(usageQuery.data.reconciliation.pendingEntries ?? 0) > 0 ? "warning" : "neutral"}
                value={formatCompactNumber(usageQuery.data.reconciliation.pendingEntries ?? 0)}
              />
              <MetricCard
                label="Drift"
                tone={(usageQuery.data.reconciliation.costDriftCents ?? 0) > 0 ? "warning" : "success"}
                value={formatCurrencyCents(usageQuery.data.reconciliation.costDriftCents ?? 0)}
              />
            </MetricGrid>
            <Card compact>
              <Heading>Top categories</Heading>
              {usageBreakdown.map((row) => (
                <ListRow
                  key={row.category}
                  accessory={<Pill tone={row.pendingCount > 0 ? "warning" : "neutral"}>{formatCurrencyCents(row.actualCostCents)}</Pill>}
                  detail={`${formatCompactNumber(row.actualTokens)} settled tokens · ${formatCompactNumber(row.pendingCount)} pending`}
                  title={row.category}
                />
              ))}
              {!usageBreakdown.length ? <Muted>No settled usage categories yet.</Muted> : null}
            </Card>
          </>
        ) : null}
      </BottomCardModal>

      <BottomCardModal
        visible={openPanel === "inbox"}
        onClose={() => setOpenPanel(null)}
        title="Inbox"
        detail="Unread alerts stay focused on what needs review now and the safest related context to reopen."
        actions={
          <InlineRow>
            <ActionButton onPress={() => setOpenPanel(null)} tone="secondary">
              Done
            </ActionButton>
            <ActionButton onPress={() => void notificationsQuery.refetch()} tone="secondary">
              Refresh
            </ActionButton>
          </InlineRow>
        }
      >
        {notificationsQuery.isLoading ? (
          <NoticeCard title="Loading inbox" tone="primary">
            Pulling the latest alerts for this workspace.
          </NoticeCard>
        ) : null}
        {notificationsQuery.error instanceof Error ? (
          <NoticeCard title="Inbox unavailable" tone="danger">
            {notificationsQuery.error.message}
          </NoticeCard>
        ) : null}
        {unreadNotifications.map((notification) => (
          <Card key={notification.id} compact variant="raised">
            <InlineRow>
              <Pill tone={getInboxNotificationTone(notification)}>Unread</Pill>
              <Pill tone="neutral">{getInboxNotificationContextLabel(notification)}</Pill>
            </InlineRow>
            <Heading level={3}>{notification.title}</Heading>
            <Muted>{notification.body}</Muted>
            <Muted>{getInboxNotificationSummary(notification)}</Muted>
            <InlineRow>
              {resolveNotificationRoute(notification.payload) ? (
                <ActionButton
                  onPress={() => {
                    setOpenPanel(null);
                    router.push(resolveNotificationRoute(notification.payload)!.href as never);
                  }}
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
        {!unreadNotifications.length && !notificationsQuery.isLoading ? (
          <NoticeCard title="Inbox clear" tone="success">
            No unread alerts need review right now.
          </NoticeCard>
        ) : null}
      </BottomCardModal>

      <BottomCardModal
        visible={openPanel === "archive"}
        onClose={() => setOpenPanel(null)}
        title="Archive"
        detail="Archive is the durable receipt lane: finished jobs plus alerts you already reviewed."
        actions={
          <InlineRow>
            <ActionButton onPress={() => setOpenPanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
      >
        <Card compact>
          <Heading>Finished work</Heading>
          {archivedJobs.map((job) => (
            <ListRow
              key={job.id}
              accessory={<Pill tone={job.status === "succeeded" ? "success" : "warning"}>{job.status.replaceAll("_", " ")}</Pill>}
              detail={`${job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
              onPress={() => {
                setOpenPanel(null);
                router.push(`/(tabs)/runs?jobId=${encodeURIComponent(job.id)}` as never);
              }}
              title={job.command?.trim() ? job.command : job.type.replaceAll("_", " ")}
            />
          ))}
          {!archivedJobs.length ? <Muted>No finished work yet.</Muted> : null}
        </Card>
        <Card compact>
          <Heading>Read alerts</Heading>
          {readNotifications.slice(0, 12).map((notification) => (
            <ListRow
              key={notification.id}
              accessory={<Pill tone="neutral">{notification.kind}</Pill>}
              detail={`${getInboxNotificationContextLabel(notification)} · ${formatRelativeTime(notification.createdAt)}`}
              onPress={() => {
                const route = resolveNotificationRoute(notification.payload);
                if (!route) {
                  return;
                }
                setOpenPanel(null);
                router.push(route.href as never);
              }}
              title={notification.title}
            />
          ))}
          {!readNotifications.length ? <Muted>No reviewed alerts yet.</Muted> : null}
        </Card>
      </BottomCardModal>

      <BottomCardModal
        visible={openPanel === "settings"}
        onClose={() => setOpenPanel(null)}
        title="Settings"
        detail="Workspace access, providers, device posture, security truth, and account controls."
        actions={
          <InlineRow>
            <ActionButton onPress={() => setOpenPanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
      >
        <Card compact variant="subtle">
          <InlineRow>
            <Pill tone={currentWorkspace?.status === "active" ? "success" : "warning"}>
              {currentWorkspace?.status ?? "no workspace"}
            </Pill>
            <Pill tone={toneForRegistrationStatus(effectiveNotificationRegistration.status)}>
              {effectiveNotificationRegistration.status}
            </Pill>
            <Pill tone="neutral">Theme {labelForThemeMode(themeMode)}</Pill>
          </InlineRow>
          <Muted>{effectiveNotificationRegistration.message ?? "Device registration is idle."}</Muted>
        </Card>

        <Card compact>
          <Heading>Workspace and account</Heading>
          <ListRow detail={currentWorkspace?.id ?? "No workspace selected"} title={currentWorkspace?.name ?? "No workspace"} />
          {otherWorkspaces.map((workspace) => (
            <ActionButton key={workspace.id} onPress={() => void switchWorkspace(workspace.id)} tone="secondary">
              Switch to {workspace.name}
            </ActionButton>
          ))}
          {!otherWorkspaces.length ? <Muted>No alternate workspaces available.</Muted> : null}
          <InlineRow>
            <ActionButton onPress={toggleTheme} tone="secondary">
              Theme: {labelForThemeMode(themeMode)}
            </ActionButton>
            <ActionButton onPress={() => void signOut()} tone="danger">
              Sign out
            </ActionButton>
          </InlineRow>
        </Card>

        <Card compact>
          <Heading>Unlock sensitive actions</Heading>
          <Muted>Refresh this short access window before deploys, provider key changes, or workspace edits.</Muted>
          <Field
            autoCapitalize="none"
            onChangeText={setStepUpPassword}
            placeholder="Enter step-up password"
            secureTextEntry
            value={stepUpPassword}
          />
          {stepUpMessage ? <Muted>{stepUpMessage}</Muted> : null}
          <ActionButton onPress={() => void performStepUp()}>Refresh unlock window</ActionButton>
        </Card>

        <Card compact>
          <Heading>Workspace controls</Heading>
          {adminWorkspaceQuery.error instanceof Error ? (
            <Muted>{adminWorkspaceQuery.error.message}</Muted>
          ) : adminWorkspaceQuery.data ? (
            <>
              <MetricGrid>
                <MetricCard label="Daily budget" tone="primary" value={formatMoney(adminWorkspaceQuery.data.workspace.dailyBudgetCents)} />
                <MetricCard label="Daily tokens" tone="neutral" value={formatCompactNumber(adminWorkspaceQuery.data.workspace.dailyTokenLimit)} />
                <MetricCard label="Active jobs" tone={adminWorkspaceQuery.data.activeJobCount > 0 ? "warning" : "success"} value={formatCompactNumber(adminWorkspaceQuery.data.activeJobCount)} />
              </MetricGrid>
              <Label>Daily budget (cents)</Label>
              <Field keyboardType="numeric" onChangeText={setWorkspaceBudgetCents} value={workspaceBudgetCents} />
              <Label>Daily token limit</Label>
              <Field keyboardType="numeric" onChangeText={setWorkspaceTokenLimit} value={workspaceTokenLimit} />
              <InlineRow>
                <ActionButton onPress={() => setWorkspaceStatus("active")} tone={workspaceStatus === "active" ? "primary" : "secondary"}>
                  Set active
                </ActionButton>
                <ActionButton onPress={() => setWorkspaceStatus("suspended")} tone={workspaceStatus === "suspended" ? "danger" : "secondary"}>
                  Set suspended
                </ActionButton>
              </InlineRow>
              {adminMessage ? <Muted>{adminMessage}</Muted> : null}
              <ActionButton disabled={savingControls} onPress={() => void saveWorkspaceControls()}>
                {savingControls ? "Saving..." : "Save workspace controls"}
              </ActionButton>
            </>
          ) : (
            <Muted>Workspace controls load here when admin access is available.</Muted>
          )}
        </Card>

        <Card compact>
          <Heading>Provider posture</Heading>
          {providerCatalogQuery.error instanceof Error ? (
            <Muted>{providerCatalogQuery.error.message}</Muted>
          ) : (
            <>
              <InlineRow>
                <Pill tone={providerRolloutSummary.callableNow > 0 ? "success" : "warning"}>
                  {providerRolloutSummary.callableNow} callable now
                </Pill>
                <Pill tone="neutral">{getRuntimeModeLabel(providerCatalogQuery.data?.runtimeMode ?? healthQuery.data?.runtimeMode ?? "mock")}</Pill>
              </InlineRow>
              {providerCatalog.map((provider) => (
                <ListRow
                  key={provider.modelId}
                  accessory={<Pill tone={getProviderAvailabilityTone(provider.readiness)}>{getProviderAvailabilityLabel(provider.readiness)}</Pill>}
                  detail={`${getProviderCredentialSourceLabel(provider.credentialSource)} · ${getProviderRolloutLabel(provider.readiness)} · ${getProviderActionLabel(provider.readiness)}`}
                  title={provider.label}
                />
              ))}
            </>
          )}
          <Label>Provider label</Label>
          <Field onChangeText={setProviderLabel} value={providerLabel} />
          <Label>Provider id</Label>
          <Field autoCapitalize="none" onChangeText={setProviderId} value={providerId} />
          <Label>Provider secret</Label>
          <Field autoCapitalize="none" onChangeText={setProviderSecret} secureTextEntry value={providerSecret} />
          {providerActionMessage ? <Muted>{providerActionMessage}</Muted> : null}
          <ActionButton disabled={!workspaceId || !providerSecret.trim() || providerActionKeyId === "save"} onPress={() => void saveProviderKey()}>
            {providerActionKeyId === "save" ? "Saving..." : "Save provider key"}
          </ActionButton>
          {providerKeys.map((key) => (
            <ListRow
              key={key.id}
              accessory={
                <ActionButton
                  disabled={providerActionKeyId === key.id}
                  onPress={() => void revokeProviderKey(key.id)}
                  size="compact"
                  tone="danger"
                >
                  {providerActionKeyId === key.id ? "Revoking..." : "Revoke"}
                </ActionButton>
              }
              detail={`${key.providerId} · ${key.secretHint}`}
              title={key.label}
            />
          ))}
        </Card>

        <Card compact>
          <Heading>Device posture</Heading>
          <Muted>{effectiveNotificationRegistration.message ?? "Notification registration is idle."}</Muted>
          {currentDeviceRecord ? (
            <ListRow
              accessory={<Pill tone={currentDeviceRecord.revokedAt ? "warning" : "success"}>{currentDeviceRecord.platform}</Pill>}
              detail={`${currentDeviceRecord.pushTokenHint} · updated ${formatRelativeTime(currentDeviceRecord.updatedAt)}`}
              title="Current device"
            />
          ) : (
            <Muted>No registered record for this device yet.</Muted>
          )}
          <InlineRow>
            <ActionButton onPress={() => void retryCurrentDeviceRegistration()} tone="secondary">
              Retry registration
            </ActionButton>
            <ActionButton onPress={() => void disconnectCurrentDevice()} tone="danger">
              Revoke this device
            </ActionButton>
          </InlineRow>
        </Card>

        <Card compact>
          <Heading>Security and runtime</Heading>
          <InlineRow>
            <Pill tone={getExecutionPostureTone(healthQuery.data?.execution)}>{getExecutionPostureLabel(healthQuery.data?.execution)}</Pill>
            <Pill tone={runtimePostureQuery.data?.activation.liveReady ? "success" : "warning"}>
              {runtimePostureQuery.data?.activation.liveReady ? "live ready" : "staged"}
            </Pill>
          </InlineRow>
          <Muted>{getExecutionRuntimeDescription(healthQuery.data ?? null)}</Muted>
          <MetricGrid>
            <MetricCard
              label="Visible risks"
              tone={riskEvents.length > 0 ? "warning" : "success"}
              value={formatCompactNumber(riskEvents.length)}
            />
            <MetricCard
              label="Critical"
              tone={(runtimePostureQuery.data?.activation.riskSummary.criticalCount ?? 0) > 0 ? "danger" : "success"}
              value={formatCompactNumber(runtimePostureQuery.data?.activation.riskSummary.criticalCount ?? 0)}
            />
            <MetricCard
              label="Startup ready"
              tone={startupReadyAssessment.tone}
              value={startupDiagnostics.startupReadyMs !== null ? `${startupDiagnostics.startupReadyMs}ms` : "pending"}
            />
          </MetricGrid>
          <ProgressBar
            detail={tabsMountedAssessment.summary}
            label="Router shell"
            tone={tabsMountedAssessment.tone}
            value={startupDiagnostics.tabsMountedMs !== null ? Math.min(startupDiagnostics.tabsMountedMs / 1200, 1) : 0}
          />
          {selectedRiskEvent ? (
            <>
              <Card compact variant="subtle">
                <InlineRow>
                  <Pill tone={getRiskEventStatusTone(selectedRiskEvent.status)}>{getRiskEventStatusLabel(selectedRiskEvent.status)}</Pill>
                  <Pill tone={toneForSeverity(selectedRiskEvent.severity)}>{selectedRiskEvent.severity}</Pill>
                  <Pill tone="neutral">{getRiskEventAcknowledgementLabel(selectedRiskEvent)}</Pill>
                </InlineRow>
                <Muted>{selectedRiskEvent.reason}</Muted>
                <Field multiline onChangeText={setRiskResolutionNote} placeholder="Resolution note" value={riskResolutionNote} />
                {riskActionMessage ? <Muted>{riskActionMessage}</Muted> : null}
                <InlineRow>
                  <ActionButton disabled={riskActionInFlight} onPress={() => void acknowledgeSelectedRiskEvent()} tone="secondary">
                    Acknowledge
                  </ActionButton>
                  <ActionButton disabled={riskActionInFlight} onPress={() => void resolveSelectedRiskEvent()}>
                    Resolve
                  </ActionButton>
                </InlineRow>
              </Card>
              {riskEvents.map((event) => (
                <ListRow
                  key={event.id}
                  accessory={<Pill tone={getRiskEventStatusTone(event.status)}>{getRiskEventStatusLabel(event.status)}</Pill>}
                  detail={`${event.severity} · ${formatRelativeTime(event.createdAt)}`}
                  onPress={() => {
                    setSelectedRiskEventId(event.id);
                    setRiskResolutionNote(event.resolutionNote ?? "");
                  }}
                  title={event.reason}
                />
              ))}
            </>
          ) : (
            <Muted>No visible risk events right now.</Muted>
          )}
        </Card>
      </BottomCardModal>
    </Screen>
  );
}
