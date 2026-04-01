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
import { formatCompactNumber, formatMoney, formatRelativeTime, getJobStatusTone } from "../../src/lib/dashboard";
import {
  getActivationItemTone,
  getActivationProviderLabel,
  getActivationStatusLabel,
  getActivationStatusTone,
  getArtifactStoreLabel,
  getDatabaseConnectivityDescription,
  getDatabaseConnectivityLabel,
  getExecutionAdapterLabel,
  getExecutionExecutorLabel,
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getExecutionRuntimeDescription,
  getImageReferenceModeLabel,
  getLiveProviderTrafficLabel,
  getLiveProviderTrafficTone,
  getRiskEventAcknowledgementLabel,
  getRiskEventStatusLabel,
  getRiskEventStatusTone,
  getWorkerModeLabel,
  getWorkerVpcEgressLabel,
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
import { getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import { getProjectPreviewState, getProjectRelatedJobs } from "../../src/lib/project-detail";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderAvailabilityTone,
  getProviderBillingPostureLabel,
  getProviderCapabilityBadges,
  getProviderCapabilitySummary,
  getProviderCredentialPostureLabel,
  getProviderCredentialSourceLabel,
  getProviderRequestPathLabel,
  getProviderRolloutLabel,
  getProviderStatusTone,
  getRuntimeModeLabel,
  summarizeProviderCatalog,
} from "../../src/lib/provider-readiness";
import {
  getBillingChannelLabel,
  getReleaseChannelLabel,
  getReleasePostureConstraints,
  getReleasePostureSummary,
} from "../../src/lib/release-posture";
import {
  assessStartupTiming,
  buildStartupDiagnosticsSnapshot,
  useStartupMetricsStore,
} from "../../src/lib/startup-metrics";
import { getSurfaceErrorSummary } from "../../src/lib/surface-feedback";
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
type SettingsLane = "device" | "providers" | "security" | "workspace";

function toneForSeverity(
  severity: string,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  const normalized = severity.toLowerCase();
  if (normalized.includes("high") || normalized.includes("critical")) {
    return "danger";
  }
  if (normalized.includes("medium") || normalized.includes("warn")) {
    return "warning";
  }
  return "neutral";
}

function toneForDeliveryStatus(
  status: string,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  const normalized = status.toLowerCase();
  if (normalized === "delivered") {
    return "success";
  }
  if (normalized === "failed") {
    return "danger";
  }
  if (normalized === "receipt_pending") {
    return "primary";
  }
  if (normalized === "processing" || normalized === "pending") {
    return "warning";
  }
  return "neutral";
}

function labelForDeliveryStatus(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "receipt_pending") {
    return "awaiting receipt";
  }
  return normalized.replaceAll("_", " ");
}

function labelForAttemptOutcome(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "receipt_pending") {
    return "ticket accepted";
  }
  return normalized.replaceAll("_", " ");
}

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

function describeDeliveryStatus(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "receipt_pending") {
    return "Expo accepted the send and Flaude is waiting for the final delivery receipt.";
  }
  if (normalized === "processing") {
    return "The worker has claimed this notification and is preparing the send.";
  }
  if (normalized === "pending") {
    return "The notification is queued and waiting for a worker slot.";
  }
  if (normalized === "skipped") {
    return "Delivery was intentionally skipped because the device or token is no longer usable.";
  }
  if (normalized === "failed") {
    return "Delivery failed and needs operator review or a retry path.";
  }
  return "Delivery was confirmed by the provider.";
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

  const [activePanel, setActivePanel] = useState<MorePanel | null>(null);
  const [settingsLane, setSettingsLane] = useState<SettingsLane>("workspace");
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
  const [showRiskHistory, setShowRiskHistory] = useState(false);
  const [selectedRiskEventId, setSelectedRiskEventId] = useState<string | null>(null);
  const [riskResolutionNote, setRiskResolutionNote] = useState("");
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
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId) && (activePanel === "projects" || activePanel === "archive"),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 20 }),
    queryKey: ["jobs", workspaceId, "more"],
    staleTime: 30_000,
  });
  const usageQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId) && activePanel === "usage",
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
  });
  const notificationsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId) && (activePanel === "inbox" || activePanel === "archive"),
    queryFn: () => api.fetchNotifications(workspaceId),
    queryKey: ["notifications", workspaceId],
    staleTime: 30_000,
  });
  const adminWorkspaceQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "workspace" && Boolean(workspaceId),
    queryFn: () => {
      if (!workspaceId) {
        throw new Error("Workspace controls require an active workspace.");
      }
      return api.fetchAdminWorkspace(workspaceId);
    },
    queryKey: ["adminWorkspace", workspaceId],
    retry: false,
    staleTime: 30_000,
  });
  const providerCatalogQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "providers" && Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 30_000,
  });
  const providerKeysQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "providers" && Boolean(workspaceId),
    queryFn: () => {
      if (!workspaceId) {
        throw new Error("Provider keys require an active workspace.");
      }
      return api.fetchProviderKeys(workspaceId);
    },
    queryKey: ["providerKeys", workspaceId],
    staleTime: 30_000,
  });
  const notificationDevicesQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "device" && Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
    staleTime: 30_000,
  });
  const notificationDeliveriesQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "device" && Boolean(workspaceId),
    queryFn: () => {
      if (!workspaceId) {
        throw new Error("Notification delivery history requires an active workspace.");
      }
      return api.fetchNotificationDeliveries(workspaceId);
    },
    queryKey: ["notificationDeliveries", workspaceId],
    retry: false,
    staleTime: 30_000,
  });
  const riskEventsQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "security" && Boolean(workspaceId),
    queryFn: () => {
      if (!workspaceId) {
        throw new Error("Risk events require an active workspace.");
      }
      return api.fetchRiskEvents(workspaceId, 12, showRiskHistory ? "all" : "active");
    },
    queryKey: ["riskEvents", workspaceId, showRiskHistory ? "all" : "active"],
    staleTime: 30_000,
  });
  const runtimePostureQuery = useQuery({
    enabled: screenActive && activePanel === "settings" && settingsLane === "security" && Boolean(workspaceId),
    queryFn: () => {
      if (!workspaceId) {
        throw new Error("Runtime rollout posture requires an active workspace.");
      }
      return api.fetchAdminRuntimePosture(workspaceId);
    },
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
  const health = healthQuery.data ?? null;
  const providerCatalog = providerCatalogQuery.data?.providers ?? [];
  const providerRolloutSummary = summarizeProviderCatalog(providerCatalog);
  const providerKeys = providerKeysQuery.data?.providerKeys ?? [];
  const notificationDevices = notificationDevicesQuery.data?.devices ?? [];
  const currentDeviceRecord = notificationDevices.find((device) => device.deviceId === deviceId) ?? null;
  const notificationDeliveries = notificationDeliveriesQuery.data ?? null;
  const workspaceDeliveries = notificationDeliveries?.workspaceDeliveries ?? [];
  const currentDeviceDeliveries = notificationDeliveries?.currentDeviceDeliveries ?? [];
  const runtimeMode = providerCatalogQuery.data?.runtimeMode ?? health?.runtimeMode ?? "mock";
  const overviewProjects = overviewQuery.data?.projects ?? [];
  const usageSummary = overviewQuery.data?.usageSummary ?? null;
  const overviewJobs = overviewQuery.data?.jobs ?? [];
  const jobs = jobsQuery.data?.jobs ?? [];
  const finishedJobs = jobs.filter((job) => ["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(job.status));
  const inboxNotifications = useMemo(
    () => sortInboxNotifications(notificationsQuery.data?.notifications ?? []),
    [notificationsQuery.data?.notifications],
  );
  const archivedNotifications = inboxNotifications.filter((notification) => Boolean(notification.readAt));
  const unreadNotifications = inboxNotifications.filter((notification) => !notification.readAt);
  const usageProgress = useMemo(() => calculateUsageProgress(usageQuery.data?.summary ?? null), [usageQuery.data?.summary]);
  const usageHeadline = buildUsageHeadline(usageQuery.data?.summary ?? null, usageQuery.data?.thresholds ?? null);
  const settlementSummary = buildUsageSettlementSummary(usageQuery.data?.reconciliation ?? null);
  const settlementDetail = describeUsageSettlement(usageQuery.data?.summary ?? null, usageQuery.data?.reconciliation ?? null);
  const usageBreakdown = useMemo(() => sortBreakdownRows(usageQuery.data?.breakdown ?? []), [usageQuery.data?.breakdown]);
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
  const riskEvents = riskEventsQuery.data?.riskEvents ?? [];
  const runtimePosture = runtimePostureQuery.data ?? null;
  const effectiveNotificationRegistration = normalizeNotificationRegistrationState({
    currentDevice: currentDeviceRecord,
    localState: notificationRegistration,
  });
  const selectedRiskEvent =
    riskEvents.find((event) => event.id === selectedRiskEventId) ?? riskEvents[0] ?? null;
  const launcherUnreadCount = overviewQuery.data?.notifications.length ?? 0;
  const previewReadyCount = overviewProjects.filter((project) => Boolean(project.previewUrl)).length;
  const usagePendingCount = usageQuery.data?.reconciliation.pendingEntries ?? 0;
  const usageErrorSummary = usageQuery.error ? getSurfaceErrorSummary(usageQuery.error) : null;
  const notificationsErrorSummary = notificationsQuery.error ? getSurfaceErrorSummary(notificationsQuery.error) : null;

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
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notificationDevices"] }),
      workspaceId ? queryClient.invalidateQueries({ queryKey: ["notificationDeliveries", workspaceId] }) : Promise.resolve(),
    ]);
  }

  async function retryCurrentDeviceRegistration() {
    requestNotificationRegistrationSync();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notificationDevices"] }),
      workspaceId ? queryClient.invalidateQueries({ queryKey: ["notificationDeliveries", workspaceId] }) : Promise.resolve(),
    ]);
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
        title="Workspace switchboard"
        detail="Keep the main tabs light. Projects, billing truth, inbox, archive, and settings all open as focused bottom cards from here."
      />

      <Card variant="subtle">
        <InlineRow>
          <Pill tone={currentWorkspace?.status === "active" ? "success" : "warning"}>
            {currentWorkspace?.status ?? "no workspace"}
          </Pill>
          <Pill tone="primary">{meQuery.data?.user.role ?? "user"}</Pill>
          <Pill tone={health?.runtimeMode === "live" ? "success" : "warning"}>
            {getRuntimeModeLabel(health?.runtimeMode ?? "mock")}
          </Pill>
        </InlineRow>
        <Heading level={1}>{currentWorkspace?.name ?? "No workspace selected"}</Heading>
        <Muted>{meQuery.data?.user.email ?? "Signed in"}</Muted>
        <Muted>{getExecutionRuntimeDescription(health)}</Muted>
        <MetricGrid>
          <MetricCard label="Projects" tone="primary" value={formatCompactNumber(overviewProjects.length)} />
          <MetricCard label="Unread" tone={launcherUnreadCount > 0 ? "warning" : "success"} value={formatCompactNumber(launcherUnreadCount)} />
          <MetricCard label="Spend today" tone="neutral" value={formatMoney(usageSummary?.settledCostCents ?? 0)} />
        </MetricGrid>
      </Card>

      <Card compact variant="subtle">
        <Heading>Quick controls</Heading>
        <InlineRow>
          <ActionButton onPress={toggleTheme} size="compact" tone="secondary">
            Theme: {labelForThemeMode(themeMode)}
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="secondary">
            Chat
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/terminal")} size="compact" tone="secondary">
            Terminal
          </ActionButton>
        </InlineRow>
      </Card>

      <Card compact>
        <Heading>Open a lane</Heading>
        <Muted>Each lane opens as a bottom card so you can stay oriented instead of scrolling through one long control stack.</Muted>
      </Card>

      <ListRow
        accessory={<Pill tone={overviewProjects.length ? "primary" : "neutral"}>{overviewProjects.length} projects</Pill>}
        detail={previewReadyCount > 0 ? `${previewReadyCount} previews ready to reopen from the phone.` : "Project state, preview posture, and next actions in one place."}
        onPress={() => setActivePanel("projects")}
        title="Projects"
      />
      <ListRow
        accessory={<Pill tone={usagePendingCount > 0 ? "warning" : "success"}>{usagePendingCount > 0 ? "settling" : "clear"}</Pill>}
        detail="Read budget, settled cost, and pending estimates like billing truth rather than raw ledger rows."
        onPress={() => setActivePanel("usage")}
        title="Usage & billing"
      />
      <ListRow
        accessory={<Pill tone={unreadNotifications.length > 0 ? "primary" : "neutral"}>{unreadNotifications.length ? `${unreadNotifications.length} new` : "clear"}</Pill>}
        detail="Reopen the exact related context without turning alerts into a dumping ground."
        onPress={() => setActivePanel("inbox")}
        title="Inbox"
      />
      <ListRow
        accessory={<Pill tone="neutral">{finishedJobs.length + archivedNotifications.length} items</Pill>}
        detail="Finished work and already-read alerts live here when you need older receipts."
        onPress={() => setActivePanel("archive")}
        title="Archive"
      />
      <ListRow
        accessory={<Pill tone="warning">settings</Pill>}
        detail="Workspace access, providers, device registration, runtime posture, and account controls."
        onPress={() => setActivePanel("settings")}
        title="Settings"
      />

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Project state stays mobile-readable here: preview readiness, recent build/deploy truth, and the fastest safe reopen path."
        onClose={() => setActivePanel(null)}
        title="Projects"
        visible={activePanel === "projects"}
      >
        {overviewQuery.isLoading ? (
          <NoticeCard title="Loading projects" tone="primary">
            Pulling project cards and preview posture for this workspace.
          </NoticeCard>
        ) : null}
        {overviewQuery.error instanceof Error ? (
          <NoticeCard
            action={
              <ActionButton onPress={() => void overviewQuery.refetch()} size="compact" tone="secondary">
                Retry projects
              </ActionButton>
            }
            title="Projects unavailable"
            tone="danger"
          >
            {overviewQuery.error.message}
          </NoticeCard>
        ) : null}
        <Card compact variant="subtle">
          <MetricGrid>
            <MetricCard label="Projects" tone="primary" value={formatCompactNumber(overviewProjects.length)} />
            <MetricCard label="Preview ready" tone={previewReadyCount > 0 ? "success" : "neutral"} value={formatCompactNumber(previewReadyCount)} />
            <MetricCard label="Recent jobs" tone={jobs.length > 0 ? "warning" : "neutral"} value={formatCompactNumber(jobs.length)} />
          </MetricGrid>
        </Card>
        {overviewProjects.map((project) => {
          const relatedJobs = getProjectRelatedJobs(project.id, jobs);
          const previewState = getProjectPreviewState(project, relatedJobs);
          const projectSummary = getProjectSurfaceSummary(project);
          const latestProjectJob = relatedJobs[0] ?? null;
          return (
            <Card key={project.id}>
              <InlineRow>
                <Pill tone={previewState.tone}>{previewState.label}</Pill>
                <Pill tone={projectSummary.typeTone}>{projectSummary.typeLabel}</Pill>
              </InlineRow>
              <Heading level={3}>{project.name}</Heading>
              <Muted>{previewState.detail}</Muted>
              {latestProjectJob ? (
                <Muted>
                  Latest job: {latestProjectJob.type.replaceAll("_", " ")} · {latestProjectJob.status.replaceAll("_", " ")} · {formatRelativeTime(latestProjectJob.createdAt)}
                </Muted>
              ) : null}
              <InlineRow>
                <ActionButton
                  onPress={() =>
                    router.push({
                      pathname: "/project/[id]",
                      params: { id: project.id },
                    })
                  }
                  size="compact"
                  tone="secondary"
                >
                  Open project
                </ActionButton>
              </InlineRow>
            </Card>
          );
        })}
        {!overviewProjects.length && !overviewQuery.isLoading ? (
          <NoticeCard title="No projects yet" tone="neutral">
            Create the first project from Home or Chat and it will appear here.
          </NoticeCard>
        ) : null}
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Settled totals, pending estimates, and drift stay separate so the phone view reads like financial truth."
        onClose={() => setActivePanel(null)}
        title="Usage & billing"
        visible={activePanel === "usage"}
      >
        {usageQuery.isLoading ? (
          <NoticeCard title="Loading usage" tone="primary">
            Pulling settled and estimated usage for the active workspace.
          </NoticeCard>
        ) : null}
        {usageErrorSummary ? (
          <NoticeCard
            action={
              <ActionButton onPress={() => void usageQuery.refetch()} size="compact" tone="secondary">
                Retry usage
              </ActionButton>
            }
            title={usageErrorSummary.title}
            tone={usageErrorSummary.tone}
          >
            {usageErrorSummary.detail}
          </NoticeCard>
        ) : null}
        <Card>
          <InlineRow>
            <Pill tone={getThresholdTone(usageQuery.data?.thresholds?.budgetState ?? "healthy")}>
              Budget {usageQuery.data?.thresholds?.budgetState ?? "healthy"}
            </Pill>
            <Pill tone={getThresholdTone(usageQuery.data?.thresholds?.tokenState ?? "healthy")}>
              Tokens {usageQuery.data?.thresholds?.tokenState ?? "healthy"}
            </Pill>
          </InlineRow>
          <Heading level={1}>{formatCurrencyCents(usageQuery.data?.summary?.settledCostCents ?? 0)} settled</Heading>
          <Muted>{usageHeadline}</Muted>
          <Muted>{settlementSummary}</Muted>
          <Muted>{settlementDetail}</Muted>
          <ProgressBar
            detail={`${formatCurrencyCents(usageQuery.data?.summary?.settledCostCents ?? 0)} of ${formatCurrencyCents(usageQuery.data?.summary?.dailyBudgetCents ?? 0)} budget used`}
            label="Daily budget"
            tone={getThresholdTone(usageQuery.data?.thresholds?.budgetState ?? "healthy")}
            value={usageProgress.budgetRatio}
          />
          <ProgressBar
            detail={`${formatCompactNumber(usageQuery.data?.summary?.settledTokens ?? 0)} of ${formatCompactNumber(usageQuery.data?.summary?.dailyTokenLimit ?? 0)} tokens used`}
            label="Daily tokens"
            tone={getThresholdTone(usageQuery.data?.thresholds?.tokenState ?? "healthy")}
            value={usageProgress.tokenRatio}
          />
        </Card>
        {usageBreakdown.slice(0, 5).map((row) => (
          <ListRow
            key={row.category}
            accessory={<Pill tone={row.pendingCount > 0 ? "warning" : "success"}>{row.pendingCount > 0 ? `${row.pendingCount} pending` : `${row.settledCount} settled`}</Pill>}
            detail={`${formatCompactNumber(row.actualTokens)} settled tokens · ${formatCurrencyCents(row.estimateCostCents)} forecast total`}
            title={row.category}
          />
        ))}
        {!usageBreakdown.length && !usageQuery.isLoading ? (
          <NoticeCard title="No billing detail yet" tone="neutral">
            Usage categories will appear after the first settled chat turn, run, build, or deploy.
          </NoticeCard>
        ) : null}
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Unread alerts and the safest reopen path stay together here so you can act without guesswork."
        onClose={() => setActivePanel(null)}
        title="Inbox"
        visible={activePanel === "inbox"}
      >
        {notificationsQuery.isLoading ? (
          <NoticeCard title="Loading inbox" tone="primary">
            Pulling the latest alerts for this workspace.
          </NoticeCard>
        ) : null}
        {notificationsErrorSummary ? (
          <NoticeCard
            action={
              <ActionButton onPress={() => void notificationsQuery.refetch()} size="compact" tone="secondary">
                Retry inbox
              </ActionButton>
            }
            title={notificationsErrorSummary.title}
            tone={notificationsErrorSummary.tone}
          >
            {notificationsErrorSummary.detail}
          </NoticeCard>
        ) : null}
        {inboxNotifications.map((notification) => (
          <Card key={notification.id}>
            <InlineRow>
              <Pill tone={getInboxNotificationTone(notification)}>{notification.readAt ? "Read" : "Unread"}</Pill>
              <Pill tone="neutral">{getInboxNotificationContextLabel(notification)}</Pill>
            </InlineRow>
            <Heading level={3}>{notification.title}</Heading>
            <Muted>{notification.body}</Muted>
            <Muted>{getInboxNotificationSummary(notification)}</Muted>
            <InlineRow>
              {resolveNotificationRoute(notification.payload) ? (
                <ActionButton
                  onPress={() => router.push(resolveNotificationRoute(notification.payload)!.href as never)}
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
        {!inboxNotifications.length && !notificationsQuery.isLoading ? (
          <NoticeCard title="Inbox clear" tone="success">
            No alerts need review right now. The next completed job or policy/security event will reopen here.
          </NoticeCard>
        ) : null}
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Archive keeps older receipts and already-read alerts out of the main flow without hiding them."
        onClose={() => setActivePanel(null)}
        title="Archive"
        visible={activePanel === "archive"}
      >
        <Card compact variant="subtle">
          <MetricGrid>
            <MetricCard label="Finished work" tone="neutral" value={formatCompactNumber(finishedJobs.length)} />
            <MetricCard label="Read alerts" tone="neutral" value={formatCompactNumber(archivedNotifications.length)} />
          </MetricGrid>
        </Card>
        <Card>
          <Heading level={3}>Finished work</Heading>
          {finishedJobs.map((job) => (
            <ListRow
              key={job.id}
              accessory={<Pill tone={job.status === "succeeded" ? "success" : job.status === "failed" ? "danger" : "neutral"}>{job.status.replaceAll("_", " ")}</Pill>}
              detail={`${job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
              onPress={() =>
                router.push({
                  pathname: "/(tabs)/terminal",
                  params: { jobId: job.id },
                })
              }
              title={job.command?.trim() || job.type.replaceAll("_", " ")}
            />
          ))}
          {!finishedJobs.length ? <Muted>No finished work is archived yet.</Muted> : null}
        </Card>
        <Card>
          <Heading level={3}>Read alerts</Heading>
          {archivedNotifications.map((notification) => (
            <ListRow
              key={notification.id}
              accessory={<Pill tone="neutral">{notification.kind}</Pill>}
              detail={`${notification.body} · ${formatRelativeTime(notification.createdAt)}`}
              onPress={() => {
                const route = resolveNotificationRoute(notification.payload);
                if (route) {
                  router.push(route.href as never);
                }
              }}
              title={notification.title}
            />
          ))}
          {!archivedNotifications.length ? <Muted>No read alerts are archived yet.</Muted> : null}
        </Card>
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Settings keeps the heavy truth in one place: workspace access, providers, device state, runtime posture, and account recovery."
        onClose={() => setActivePanel(null)}
        title="Settings"
        visible={activePanel === "settings"}
      >
        <Card compact variant="subtle">
          <InlineRow>
            <ActionButton onPress={() => setSettingsLane("workspace")} size="compact" tone={settingsLane === "workspace" ? "primary" : "secondary"}>
              Workspace
            </ActionButton>
            <ActionButton onPress={() => setSettingsLane("providers")} size="compact" tone={settingsLane === "providers" ? "primary" : "secondary"}>
              Providers
            </ActionButton>
            <ActionButton onPress={() => setSettingsLane("device")} size="compact" tone={settingsLane === "device" ? "primary" : "secondary"}>
              Device
            </ActionButton>
            <ActionButton onPress={() => setSettingsLane("security")} size="compact" tone={settingsLane === "security" ? "primary" : "secondary"}>
              Security
            </ActionButton>
          </InlineRow>
        </Card>

        {settingsLane === "workspace" ? (
          <>
            <Card>
              <Heading level={3}>Workspace and app</Heading>
              <Muted>Switch workspaces, refresh sensitive access, and keep startup calmness visible on this device.</Muted>
              <MetricGrid>
                <MetricCard label="Ready" tone={startupReadyAssessment.tone} value={startupDiagnostics.startupReadyMs !== null ? `${startupDiagnostics.startupReadyMs}ms` : "pending"} />
                <MetricCard label="Router" tone={tabsMountedAssessment.tone} value={startupDiagnostics.tabsMountedMs !== null ? `${startupDiagnostics.tabsMountedMs}ms` : "pending"} />
              </MetricGrid>
              <Muted>{tabsMountedAssessment.summary}</Muted>
              {currentWorkspace ? (
                <Card compact variant="subtle">
                  <InlineRow>
                    <Pill tone={currentWorkspace.status === "active" ? "success" : "warning"}>{currentWorkspace.status}</Pill>
                    <Pill tone="primary">{currentWorkspace.name}</Pill>
                  </InlineRow>
                  <Muted>{currentWorkspace.id}</Muted>
                </Card>
              ) : null}
              {otherWorkspaces.map((workspace) => (
                <ActionButton key={workspace.id} onPress={() => void switchWorkspace(workspace.id)} tone="secondary">
                  Switch to {workspace.name}
                </ActionButton>
              ))}
              {!otherWorkspaces.length ? <Muted>No alternate workspaces available.</Muted> : null}
            </Card>

            <Card>
              <Heading level={3}>Release posture</Heading>
              <InlineRow>
                <Pill tone="warning">{getReleaseChannelLabel()}</Pill>
                <Pill tone="neutral">{getBillingChannelLabel()}</Pill>
              </InlineRow>
              <Muted>{getReleasePostureSummary()}</Muted>
              <Muted>{getReleasePostureConstraints()}</Muted>
            </Card>

            <Card>
              <Heading level={3}>Sensitive actions</Heading>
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

            <Card>
              <Heading level={3}>Workspace controls</Heading>
              {adminWorkspaceQuery.error instanceof Error ? (
                <Muted>{adminWorkspaceQuery.error.message}</Muted>
              ) : adminWorkspaceQuery.isLoading ? (
                <Muted>Loading workspace controls...</Muted>
              ) : adminWorkspaceQuery.data ? (
                <>
                  <MetricGrid>
                    <MetricCard label="Daily budget" tone="primary" value={formatMoney(adminWorkspaceQuery.data.workspace.dailyBudgetCents)} />
                    <MetricCard label="Daily tokens" tone="neutral" value={formatCompactNumber(adminWorkspaceQuery.data.workspace.dailyTokenLimit)} />
                  </MetricGrid>
                  <ProgressBar
                    detail={`${formatMoney(adminWorkspaceQuery.data.usageSummary?.settledCostCents ?? 0)} settled so far`}
                    label="Budget posture"
                    tone={adminWorkspaceQuery.data.workspace.status === "active" ? "primary" : "warning"}
                    value={
                      adminWorkspaceQuery.data.workspace.dailyBudgetCents > 0
                        ? (adminWorkspaceQuery.data.usageSummary?.settledCostCents ?? 0) / adminWorkspaceQuery.data.workspace.dailyBudgetCents
                        : 0
                    }
                  />
                  <Label>Daily budget (cents)</Label>
                  <Field keyboardType="numeric" onChangeText={setWorkspaceBudgetCents} value={workspaceBudgetCents} />
                  <Label>Daily token limit</Label>
                  <Field keyboardType="numeric" onChangeText={setWorkspaceTokenLimit} value={workspaceTokenLimit} />
                  <InlineRow>
                    <ActionButton onPress={() => setWorkspaceStatus("active")} size="compact" tone={workspaceStatus === "active" ? "primary" : "secondary"}>
                      Set active
                    </ActionButton>
                    <ActionButton onPress={() => setWorkspaceStatus("suspended")} size="compact" tone={workspaceStatus === "suspended" ? "danger" : "secondary"}>
                      Set suspended
                    </ActionButton>
                  </InlineRow>
                  {adminMessage ? <Muted>{adminMessage}</Muted> : null}
                  <ActionButton disabled={savingControls} onPress={() => void saveWorkspaceControls()}>
                    {savingControls ? "Saving..." : "Save workspace controls"}
                  </ActionButton>
                </>
              ) : (
                <Muted>Workspace admin controls are unavailable for this account or workspace.</Muted>
              )}
            </Card>

            <Card>
              <Heading level={3}>Account</Heading>
              <Muted>Sign out clears the local session and revokes this device registration.</Muted>
              <ActionButton onPress={() => void signOut()} tone="danger">
                Sign out
              </ActionButton>
            </Card>
          </>
        ) : null}

        {settingsLane === "providers" ? (
          <>
            <Card>
              <Heading level={3}>Provider rollout posture</Heading>
              {providerCatalogQuery.error instanceof Error ? (
                <Muted>{providerCatalogQuery.error.message}</Muted>
              ) : providerCatalogQuery.isLoading ? (
                <Muted>Loading provider posture...</Muted>
              ) : (
                <>
                  <InlineRow>
                    <Pill tone={runtimeMode === "live" ? "success" : "warning"}>{getRuntimeModeLabel(runtimeMode)}</Pill>
                    <Pill tone={providerRolloutSummary.callableNow > 0 ? "success" : "neutral"}>{providerRolloutSummary.callableNow} callable now</Pill>
                    <Pill tone={providerRolloutSummary.stagedOff > 0 ? "primary" : "neutral"}>{providerRolloutSummary.stagedOff} staged off</Pill>
                  </InlineRow>
                  {providerCatalog.map((provider) => (
                    <Card compact key={provider.modelId} variant="subtle">
                      <InlineRow>
                        <Pill tone="primary">{provider.providerId}</Pill>
                        <Pill tone={getProviderStatusTone(provider.status)}>{getProviderAvailabilityLabel(provider.readiness)}</Pill>
                        <Pill tone={getProviderAvailabilityTone(provider.readiness)}>{getProviderRequestPathLabel(provider.readiness.requestPath)}</Pill>
                      </InlineRow>
                      <Heading level={3}>{provider.label}</Heading>
                      <InlineRow>
                        {getProviderCapabilityBadges(provider).map((badge) => (
                          <Pill key={`${provider.modelId}-${badge}`} tone="neutral">
                            {badge}
                          </Pill>
                        ))}
                      </InlineRow>
                      <Muted>{getProviderActionLabel(provider.readiness)}</Muted>
                      <Muted>{getProviderCapabilitySummary(provider)}</Muted>
                      <Muted>{getProviderCredentialPostureLabel(provider)} · {getProviderBillingPostureLabel(provider.readiness)}</Muted>
                      <Muted>{getProviderRolloutLabel(provider.readiness)} · {getProviderCredentialSourceLabel(provider.credentialSource)}</Muted>
                    </Card>
                  ))}
                </>
              )}
            </Card>

            <Card>
              <Heading level={3}>Workspace provider keys</Heading>
              <Label>Label</Label>
              <Field onChangeText={setProviderLabel} value={providerLabel} />
              <Label>Provider ID</Label>
              <Field autoCapitalize="none" onChangeText={setProviderId} value={providerId} />
              <Label>Secret</Label>
              <Field autoCapitalize="none" onChangeText={setProviderSecret} secureTextEntry value={providerSecret} />
              {providerActionMessage ? <Muted>{providerActionMessage}</Muted> : null}
              <ActionButton disabled={providerActionKeyId !== null} onPress={() => void saveProviderKey()}>
                {providerActionKeyId === "save" ? "Saving..." : "Save provider key"}
              </ActionButton>
              {providerKeys.map((key) => (
                <Card compact key={key.id} variant="subtle">
                  <InlineRow>
                    <Pill tone="primary">{key.providerId}</Pill>
                    <Pill tone="neutral">{key.secretHint}</Pill>
                  </InlineRow>
                  <Heading level={3}>{key.label}</Heading>
                  <Muted>Updated {formatRelativeTime(key.updatedAt)}</Muted>
                  <ActionButton disabled={providerActionKeyId !== null} onPress={() => void revokeProviderKey(key.id)} tone="danger" size="compact">
                    {providerActionKeyId === key.id ? "Revoking..." : "Revoke key"}
                  </ActionButton>
                </Card>
              ))}
              {!providerKeys.length ? <Muted>No provider keys saved for this workspace.</Muted> : null}
            </Card>
          </>
        ) : null}

        {settingsLane === "device" ? (
          <>
            <Card>
              <Heading level={3}>This device</Heading>
              <InlineRow>
                <Pill tone={toneForRegistrationStatus(effectiveNotificationRegistration.status)}>{effectiveNotificationRegistration.status}</Pill>
                <Pill tone="neutral">{effectiveNotificationRegistration.tokenHint ?? "no token hint"}</Pill>
              </InlineRow>
              <Muted>{effectiveNotificationRegistration.message ?? "Check this device registration and recent push truth."}</Muted>
              {effectiveNotificationRegistration.updatedAt ? <Muted>Updated {formatRelativeTime(effectiveNotificationRegistration.updatedAt)}</Muted> : null}
              <InlineRow>
                <ActionButton onPress={() => void retryCurrentDeviceRegistration()} tone="secondary" size="compact">
                  Retry push sync
                </ActionButton>
                <ActionButton onPress={() => void disconnectCurrentDevice()} tone="secondary" size="compact">
                  Disconnect
                </ActionButton>
              </InlineRow>
              {currentDeviceRecord ? (
                <Card compact variant="subtle">
                  <InlineRow>
                    <Pill tone="primary">{currentDeviceRecord.platform}</Pill>
                    <Pill tone={currentDeviceRecord.revokedAt ? "danger" : "success"}>
                      {currentDeviceRecord.revokedAt ? "revoked" : "current device"}
                    </Pill>
                  </InlineRow>
                  <Heading level={3}>{currentDeviceRecord.pushTokenHint}</Heading>
                  <Muted>{currentDeviceRecord.workspaceId ?? "not pinned to a workspace"}</Muted>
                </Card>
              ) : null}
            </Card>

            <Card>
              <Heading level={3}>Recent push attempts</Heading>
              {notificationDeliveriesQuery.error instanceof Error ? (
                <Muted>{notificationDeliveriesQuery.error.message}</Muted>
              ) : notificationDeliveriesQuery.isLoading ? (
                <Muted>Loading delivery history...</Muted>
              ) : (
                <>
                  <MetricGrid>
                    <MetricCard label="Workspace deliveries" tone="primary" value={formatCompactNumber(workspaceDeliveries.length)} />
                    <MetricCard label="This device" tone="success" value={formatCompactNumber(currentDeviceDeliveries.length)} />
                  </MetricGrid>
                  {workspaceDeliveries.slice(0, 3).map((delivery) => (
                    <Card compact key={delivery.delivery.id} variant="subtle">
                      <InlineRow>
                        <Pill tone={toneForDeliveryStatus(delivery.delivery.status)}>{labelForDeliveryStatus(delivery.delivery.status)}</Pill>
                        <Pill tone="neutral">{delivery.delivery.attemptCount} attempts</Pill>
                      </InlineRow>
                      <Heading level={3}>{delivery.notification.title}</Heading>
                      <Muted>{describeDeliveryStatus(delivery.delivery.status)}</Muted>
                      {delivery.attempts.slice(0, 2).map((attempt) => (
                        <Muted key={attempt.id}>{labelForAttemptOutcome(attempt.outcome)} · {attempt.provider} · {formatRelativeTime(attempt.startedAt)}</Muted>
                      ))}
                    </Card>
                  ))}
                  {!workspaceDeliveries.length ? <Muted>No delivery history yet.</Muted> : null}
                </>
              )}
            </Card>
          </>
        ) : null}

        {settingsLane === "security" ? (
          <>
            <Card>
              <Heading level={3}>Runtime posture</Heading>
              <InlineRow>
                <Pill tone={getExecutionPostureTone(health?.execution)}>{getExecutionPostureLabel(health?.execution)}</Pill>
                <Pill tone={health?.worker === "external" ? "success" : "warning"}>{getWorkerModeLabel(health?.worker)}</Pill>
                <Pill tone={health?.artifactStore === "gcs" ? "success" : "warning"}>{getArtifactStoreLabel(health?.artifactStore)}</Pill>
              </InlineRow>
              <MetricGrid>
                <MetricCard label="Adapter" tone="primary" value={getExecutionAdapterLabel(health?.execution.adapterKind)} />
                <MetricCard label="Executor" tone="neutral" value={getExecutionExecutorLabel(health?.execution.executorKind)} />
                <MetricCard label="Database" tone={health?.database.remote ? "success" : "warning"} value={getDatabaseConnectivityLabel(health?.database)} />
              </MetricGrid>
              <Muted>{getDatabaseConnectivityDescription(health?.database)}</Muted>
            </Card>

            <Card>
              <Heading level={3}>Live provider rollout</Heading>
              {runtimePostureQuery.error instanceof Error ? (
                <Muted>{runtimePostureQuery.error.message}</Muted>
              ) : runtimePostureQuery.isLoading ? (
                <Muted>Loading rollout posture...</Muted>
              ) : runtimePosture ? (
                <>
                  <InlineRow>
                    <Pill tone={getActivationStatusTone(runtimePosture.activation)}>{getActivationStatusLabel(runtimePosture.activation)}</Pill>
                    <Pill tone={runtimePosture.runtimeMode === "live" ? "success" : "warning"}>{getRuntimeModeLabel(runtimePosture.runtimeMode)}</Pill>
                    <Pill tone={getLiveProviderTrafficTone(runtimePosture.liveProviderTraffic)}>{getLiveProviderTrafficLabel(runtimePosture.liveProviderTraffic)}</Pill>
                    <Pill tone={runtimePosture.rollout.imageReferenceMode === "digest" ? "success" : runtimePosture.rollout.imageReferenceMode === "tag" ? "warning" : "neutral"}>{getImageReferenceModeLabel(runtimePosture.rollout.imageReferenceMode)}</Pill>
                  </InlineRow>
                  <MetricGrid>
                    <MetricCard label="Live providers" tone={getActivationStatusTone(runtimePosture.activation)} value={`${runtimePosture.activation.liveCallableProviderCount} callable`} />
                    <MetricCard label="Risk review" tone={runtimePosture.activation.riskSummary.highOrHigherCount > 0 || runtimePosture.activation.riskSummary.blockingActions > 0 ? "warning" : "success"} value={`${runtimePosture.activation.riskSummary.highOrHigherCount} high+`} />
                    <MetricCard label="Provider path" tone={getLiveProviderTrafficTone(runtimePosture.liveProviderTraffic)} value={runtimePosture.liveProviderTraffic.service} />
                    <MetricCard label="Worker egress" tone={runtimePosture.rollout.workerUseVpcConnector && runtimePosture.rollout.workerVpcEgress === "private-ranges-only" ? "warning" : "neutral"} value={getWorkerVpcEgressLabel(runtimePosture.rollout.workerUseVpcConnector, runtimePosture.rollout.workerVpcEgress)} />
                  </MetricGrid>
                  {runtimePosture.activation.blockers.map((item) => (
                    <Card compact key={item.code} variant="subtle">
                      <InlineRow>
                        <Pill tone={getActivationItemTone("blocker")}>blocking</Pill>
                        <Pill tone="neutral">{item.code.replaceAll("_", " ")}</Pill>
                      </InlineRow>
                      <Muted>{item.summary}</Muted>
                    </Card>
                  ))}
                  {runtimePosture.activation.warnings.map((item) => (
                    <Card compact key={item.code} variant="subtle">
                      <InlineRow>
                        <Pill tone={getActivationItemTone("warning")}>review</Pill>
                        <Pill tone="neutral">{item.code.replaceAll("_", " ")}</Pill>
                      </InlineRow>
                      <Muted>{item.summary}</Muted>
                    </Card>
                  ))}
                  <Muted>{runtimePosture.liveProviderTraffic.summary}</Muted>
                </>
              ) : null}
            </Card>

            <Card>
              <Heading level={3}>Risk events</Heading>
              <InlineRow>
                <ActionButton onPress={() => setShowRiskHistory(false)} size="compact" tone={!showRiskHistory ? "primary" : "secondary"}>
                  Active only
                </ActionButton>
                <ActionButton onPress={() => setShowRiskHistory(true)} size="compact" tone={showRiskHistory ? "primary" : "secondary"}>
                  Include history
                </ActionButton>
              </InlineRow>
              {selectedRiskEvent ? (
                <Card compact variant="subtle">
                  <InlineRow>
                    <Pill tone={toneForSeverity(selectedRiskEvent.severity)}>{selectedRiskEvent.severity}</Pill>
                    <Pill tone={getRiskEventStatusTone(selectedRiskEvent.status)}>{getRiskEventStatusLabel(selectedRiskEvent.status)}</Pill>
                    <Pill tone="neutral">{selectedRiskEvent.action}</Pill>
                  </InlineRow>
                  <Heading level={3}>{selectedRiskEvent.reason}</Heading>
                  <Muted>{getRiskEventAcknowledgementLabel(selectedRiskEvent)}</Muted>
                  <Label>Optional note</Label>
                  <Field onChangeText={setRiskResolutionNote} placeholder="Short resolution note" maxLength={120} value={riskResolutionNote} />
                  {riskActionMessage ? <Muted>{riskActionMessage}</Muted> : null}
                  <InlineRow>
                    <ActionButton disabled={riskActionInFlight || selectedRiskEvent.status === "resolved"} onPress={() => void acknowledgeSelectedRiskEvent()} size="compact" tone="secondary">
                      {riskActionInFlight ? "Saving..." : selectedRiskEvent.status === "acknowledged" ? "Update acknowledgment" : "Acknowledge"}
                    </ActionButton>
                    <ActionButton disabled={riskActionInFlight} onPress={() => void resolveSelectedRiskEvent()} size="compact" tone={selectedRiskEvent.status === "resolved" ? "secondary" : "primary"}>
                      {riskActionInFlight ? "Saving..." : selectedRiskEvent.status === "resolved" ? "Update resolution" : "Resolve"}
                    </ActionButton>
                  </InlineRow>
                </Card>
              ) : null}
              {riskEvents.map((event) => (
                <ListRow
                  key={event.id}
                  accessory={<Pill tone={getRiskEventStatusTone(event.status)}>{getRiskEventStatusLabel(event.status)}</Pill>}
                  detail={`${event.action} · ${formatRelativeTime(event.createdAt)}`}
                  onPress={() => {
                    setSelectedRiskEventId(event.id);
                    setRiskResolutionNote(event.resolutionNote ?? "");
                  }}
                  title={event.reason}
                />
              ))}
              {!riskEvents.length ? <Muted>{showRiskHistory ? "No risk events recorded yet." : "No active risk events right now."}</Muted> : null}
            </Card>
          </>
        ) : null}
      </BottomCardModal>
    </Screen>
  );
}
