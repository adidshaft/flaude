import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActionButton,
  Card,
  Divider,
  Field,
  Heading,
  InlineRow,
  Label,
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
import { formatCompactNumber, formatMoney, formatRelativeTime } from "../../src/lib/dashboard";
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
  getImageReferenceModeLabel,
  getLiveProviderTrafficLabel,
  getLiveProviderTrafficTone,
  getExecutionRuntimeDescription,
  getRiskEventAcknowledgementLabel,
  getRiskEventStatusLabel,
  getRiskEventStatusTone,
  getWorkerModeLabel,
  getWorkerVpcEgressLabel,
} from "../../src/lib/execution-posture";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderAvailabilityTone,
  getProviderBillingPostureLabel,
  getProviderCredentialPostureLabel,
  getProviderCredentialSourceLabel,
  getProviderRequestPathLabel,
  getProviderRolloutLabel,
  getProviderStatusTone,
  getRuntimeModeLabel,
  summarizeProviderCatalog,
} from "../../src/lib/provider-readiness";
import { normalizeNotificationRegistrationState } from "../../src/lib/notification-registration";
import {
  assessStartupTiming,
  buildStartupDiagnosticsSnapshot,
  useStartupMetricsStore,
} from "../../src/lib/startup-metrics";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";
import { useThemeStore } from "../../src/theme/store";

type MoreSectionKey = "notifications" | "providers" | "security" | "workspace";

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

  const [openSections, setOpenSections] = useState<Record<MoreSectionKey, boolean>>({
    notifications: false,
    providers: false,
    security: false,
    workspace: false,
  });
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

  const workspaceSectionOpen = openSections.workspace;
  const providerSectionOpen = openSections.providers;
  const notificationSectionOpen = openSections.notifications;
  const securitySectionOpen = openSections.security;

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
  const adminWorkspaceQuery = useQuery({
    enabled: screenActive && workspaceSectionOpen && Boolean(workspaceId),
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
    enabled: screenActive && providerSectionOpen && Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 30_000,
  });
  const providerKeysQuery = useQuery({
    enabled: screenActive && providerSectionOpen && Boolean(workspaceId),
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
    enabled: screenActive && notificationSectionOpen && Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
    staleTime: 30_000,
  });
  const notificationDeliveriesQuery = useQuery({
    enabled: screenActive && notificationSectionOpen && Boolean(workspaceId),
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
    enabled: screenActive && securitySectionOpen && Boolean(workspaceId),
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
    enabled: screenActive && securitySectionOpen && Boolean(workspaceId),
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
  const adminWorkspace = adminWorkspaceQuery.data ?? null;
  const adminAccessMessage =
    adminWorkspaceQuery.error instanceof Error
      ? adminWorkspaceQuery.error.message
      : "Workspace controls load here when admin access is available.";
  const providerCatalog = providerCatalogQuery.data?.providers ?? [];
  const providerRolloutSummary = summarizeProviderCatalog(providerCatalog);
  const providerKeys = providerKeysQuery.data?.providerKeys ?? [];
  const providerAccessMessage =
    providerKeysQuery.error instanceof Error
      ? providerKeysQuery.error.message
      : providerCatalogQuery.error instanceof Error
        ? providerCatalogQuery.error.message
        : "Provider readiness and workspace keys load here when admin access is available.";
  const runtimeMode = providerCatalogQuery.data?.runtimeMode ?? health?.runtimeMode ?? "mock";
  const readyProviderCount = providerRolloutSummary.callableNow;
  const notificationDevices = notificationDevicesQuery.data?.devices ?? [];
  const currentDeviceRecord = notificationDevices.find((device) => device.deviceId === deviceId) ?? null;
  const notificationDeliveries = notificationDeliveriesQuery.data ?? null;
  const workspaceDeliveries = notificationDeliveries?.workspaceDeliveries ?? [];
  const currentDeviceDeliveries = notificationDeliveries?.currentDeviceDeliveries ?? [];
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
  const homeFocusAssessment = assessStartupTiming("home_focus", startupDiagnostics.firstScreenFocusMs.home);
  const runsFocusAssessment = assessStartupTiming("runs_focus", startupDiagnostics.firstScreenFocusMs.runs);
  const startupSecondarySummary = [
    startupDiagnostics.fontsLoadedMs !== null ? `Fonts ${startupDiagnostics.fontsLoadedMs}ms` : null,
    startupDiagnostics.sessionBootstrapMs !== null ? `Session ${startupDiagnostics.sessionBootstrapMs}ms` : null,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" · ");
  const riskEvents = riskEventsQuery.data?.riskEvents ?? [];
  const [selectedRiskEventId, setSelectedRiskEventId] = useState<string | null>(null);
  const [riskResolutionNote, setRiskResolutionNote] = useState("");
  const [riskActionMessage, setRiskActionMessage] = useState<string | null>(null);
  const [riskActionInFlight, setRiskActionInFlight] = useState(false);
  const runtimePosture = runtimePostureQuery.data ?? null;
  const runtimePostureAccessMessage =
    runtimePostureQuery.error instanceof Error
      ? runtimePostureQuery.error.message
      : "Runtime rollout posture appears here when admin access is available.";
  const selectedRiskEvent =
    riskEvents.find((event) => event.id === selectedRiskEventId) ?? riskEvents[0] ?? null;
  const effectiveNotificationRegistration = normalizeNotificationRegistrationState({
    currentDevice: currentDeviceRecord,
    localState: notificationRegistration,
  });
  const effectiveNotificationStatus = effectiveNotificationRegistration.status;
  const effectiveNotificationMessage = effectiveNotificationRegistration.message;
  const providerSummary = providerSectionOpen
    ? `${readyProviderCount} ready now`
    : `${getRuntimeModeLabel(runtimeMode)} runtime`;
  const runtimeSummary = securitySectionOpen
    ? `${riskEvents.length} visible risk events`
    : `${getExecutionPostureLabel(health?.execution)} execution`;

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

  function toggleSection(section: MoreSectionKey) {
    setOpenSections((current) => {
      if (current[section]) {
        return {
          notifications: false,
          providers: false,
          security: false,
          workspace: false,
        };
      }

      return {
        notifications: false,
        providers: false,
        security: false,
        workspace: false,
        [section]: true,
      };
    });
  }

  async function performStepUp() {
    setStepUpMessage(null);

    try {
      await api.stepUp(stepUpPassword);
      setStepUpPassword("");
      setStepUpMessage("Sensitive actions are unlocked for a short window.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        workspaceId
          ? queryClient.invalidateQueries({ queryKey: ["adminWorkspace", workspaceId] })
          : Promise.resolve(),
        workspaceId
          ? queryClient.invalidateQueries({ queryKey: ["adminRuntimePosture", workspaceId] })
          : Promise.resolve(),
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
      setProviderActionMessage(
        `${getActivationProviderLabel(response.providerKey.providerId as "openai" | "anthropic" | "gemini")} key revoked.`,
      );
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
      const message = error instanceof Error ? error.message : "Workspace control update failed.";
      setAdminMessage(message);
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
    await Promise.all([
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
      }),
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
      workspaceId
        ? queryClient.invalidateQueries({ queryKey: ["notificationDeliveries", workspaceId] })
        : Promise.resolve(),
    ]);
  }

  async function retryCurrentDeviceRegistration() {
    requestNotificationRegistrationSync();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notificationDevices"] }),
      workspaceId
        ? queryClient.invalidateQueries({ queryKey: ["notificationDeliveries", workspaceId] })
        : Promise.resolve(),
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
        title="Controls and access"
        detail="Open one lane at a time. Everything else stays quiet until you need it."
      />

      <Card variant="subtle">
        <InlineRow>
          <Pill tone={currentWorkspace?.status === "active" ? "success" : "warning"}>
            {currentWorkspace?.status ?? "no workspace"}
          </Pill>
          <Pill tone="primary">{meQuery.data?.user.role ?? "user"}</Pill>
          <Pill tone={runtimeMode === "live" ? "success" : "warning"}>
            {getRuntimeModeLabel(runtimeMode)}
          </Pill>
        </InlineRow>
        <Heading level={1}>{currentWorkspace?.name ?? "No workspace selected"}</Heading>
        <Muted>{meQuery.data?.user.email ?? "Signed in"}</Muted>
        {meQuery.data?.session ? <Muted>Session device {meQuery.data.session.deviceId}</Muted> : null}
        <Muted>{getExecutionRuntimeDescription(health)}</Muted>
        <MetricGrid>
          <MetricCard
            label="Execution"
            tone={getExecutionPostureTone(health?.execution)}
            value={getExecutionPostureLabel(health?.execution)}
          />
          <MetricCard
            label="Worker"
            tone={health?.worker === "external" ? "success" : "warning"}
            value={getWorkerModeLabel(health?.worker)}
          />
          <MetricCard
            label="Database"
            tone={health?.database.remote ? "success" : "warning"}
            value={getDatabaseConnectivityLabel(health?.database)}
          />
          <MetricCard
            label="Artifacts"
            tone={health?.artifactStore === "gcs" ? "success" : "warning"}
            value={getArtifactStoreLabel(health?.artifactStore)}
          />
        </MetricGrid>
      </Card>

      <Card compact variant="subtle">
        <Heading>Startup calm</Heading>
        <Muted>Named budgets keep launch, router shell, and first-tab focus honest on this session.</Muted>
        <MetricGrid>
          <MetricCard
            detail={startupDiagnostics.startupReadyMs !== null ? `Hydrated + fonts ready · ${startupReadyAssessment.label}` : "Still measuring this session"}
            label="Ready"
            tone={startupReadyAssessment.tone}
            value={startupDiagnostics.startupReadyMs !== null ? `${startupDiagnostics.startupReadyMs}ms` : "pending"}
          />
          <MetricCard
            detail={startupDiagnostics.tabsMountedMs !== null ? `Floating tab shell · ${tabsMountedAssessment.label}` : "Still measuring this session"}
            label="Router"
            tone={tabsMountedAssessment.tone}
            value={startupDiagnostics.tabsMountedMs !== null ? `${startupDiagnostics.tabsMountedMs}ms` : "pending"}
          />
          <MetricCard
            detail={
              startupDiagnostics.firstScreenFocusMs.home !== undefined
                ? `First Home focus · ${homeFocusAssessment.label}`
                : "Not measured yet"
            }
            label="Home"
            tone={homeFocusAssessment.tone}
            value={
              startupDiagnostics.firstScreenFocusMs.home !== undefined
                ? `${startupDiagnostics.firstScreenFocusMs.home}ms`
                : "not yet"
            }
          />
          <MetricCard
            detail={
              startupDiagnostics.firstScreenFocusMs.runs !== undefined
                ? `First Runs focus · ${runsFocusAssessment.label}`
                : "Not measured yet"
            }
            label="Runs"
            tone={runsFocusAssessment.tone}
            value={
              startupDiagnostics.firstScreenFocusMs.runs !== undefined
                ? `${startupDiagnostics.firstScreenFocusMs.runs}ms`
                : "not yet"
            }
          />
        </MetricGrid>
        {startupSecondarySummary ? <Muted>{startupSecondarySummary}</Muted> : null}
        <Muted>{tabsMountedAssessment.summary}</Muted>
      </Card>

      <Card compact variant="subtle">
        <Heading>Need now</Heading>
        <Muted>Use one lane at a time so spend, device, and rollout checks stay easy to scan.</Muted>
        <Divider />
        <ListRow
          accessory={<Pill tone={workspaceSectionOpen ? "success" : "warning"}>{workspaceSectionOpen ? "open" : "unlock"}</Pill>}
          detail="Refresh the short unlock window before deploys, workspace edits, or provider key changes."
          onPress={() => toggleSection("workspace")}
          title="Sensitive actions"
        />
        <ListRow
          accessory={<Pill tone={providerSectionOpen ? "success" : "neutral"}>{providerSectionOpen ? "open" : "review"}</Pill>}
          detail={providerSummary}
          onPress={() => toggleSection("providers")}
          title="Provider readiness"
        />
        <ListRow
          accessory={<Pill tone={toneForRegistrationStatus(effectiveNotificationStatus)}>{effectiveNotificationStatus}</Pill>}
          detail={effectiveNotificationMessage ?? "Check this device registration and recent push truth."}
          onPress={() => toggleSection("notifications")}
          title="Push on this phone"
        />
        <ListRow
          accessory={<Pill tone={securitySectionOpen ? "success" : "neutral"}>{securitySectionOpen ? "open" : "review"}</Pill>}
          detail={runtimeSummary}
          onPress={() => toggleSection("security")}
          title="Runtime posture and risk"
        />
      </Card>

      <Card compact variant="subtle">
        <Heading>Quick jump</Heading>
        <Muted>Fast paths for the screens and controls you reopen the most.</Muted>
        <InlineRow>
          <ActionButton onPress={() => router.push("/(tabs)/usage")} tone="secondary">
            Usage
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/inbox")} tone="secondary">
            Inbox
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} tone="secondary">
            Chat
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/runs")} tone="secondary">
            Runs
          </ActionButton>
          <ActionButton onPress={toggleTheme} size="compact" tone="secondary">
            Theme: {labelForThemeMode(themeMode)}
          </ActionButton>
        </InlineRow>
      </Card>

      {workspaceSectionOpen ? (
        <>
          <Card>
            <Heading>Workspace switcher</Heading>
            <Muted>
              Each workspace carries its own spend controls, provider keys, and abuse posture.
            </Muted>
            <Divider />
            {currentWorkspace ? (
              <Card compact>
                <InlineRow>
                  <Pill tone="success">Current</Pill>
                  <Pill tone="primary">{currentWorkspace.name}</Pill>
                </InlineRow>
                <Muted>{currentWorkspace.id}</Muted>
              </Card>
            ) : null}
            {otherWorkspaces.map((workspace) => (
              <ActionButton
                key={workspace.id}
                onPress={() => void switchWorkspace(workspace.id)}
                tone="secondary"
              >
                Switch to {workspace.name}
              </ActionButton>
            ))}
            {!otherWorkspaces.length ? <Muted>No alternate workspaces available.</Muted> : null}
          </Card>

          <Card>
            <Heading>Unlock sensitive actions</Heading>
            <Muted>
              Refresh this short access window before deploys, provider key changes, or other
              high-impact workspace edits.
            </Muted>
            <Divider />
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
            <Heading>Workspace controls</Heading>
            <Muted>
              {adminWorkspace
                ? "Budget, token caps, and workspace state come from the admin workspace endpoint."
                : adminAccessMessage}
            </Muted>
            <Divider />
            {adminWorkspace ? (
              <>
                <InlineRow>
                  <Pill tone={adminWorkspace.workspace.status === "active" ? "success" : "warning"}>
                    {adminWorkspace.workspace.status}
                  </Pill>
                  <Pill tone={adminWorkspace.activeJobCount > 0 ? "warning" : "neutral"}>
                    {formatCompactNumber(adminWorkspace.activeJobCount)} active jobs
                  </Pill>
                </InlineRow>
                <MetricGrid>
                  <MetricCard
                    detail={`${formatCompactNumber(adminWorkspace.usageSummary?.settledTokens ?? 0)} settled tokens today`}
                    label="Daily budget"
                    tone={adminWorkspace.workspace.status === "active" ? "primary" : "warning"}
                    value={formatMoney(adminWorkspace.workspace.dailyBudgetCents)}
                  />
                  <MetricCard
                    detail={`${formatMoney(adminWorkspace.usageSummary?.settledCostCents ?? 0)} settled cost today`}
                    label="Daily tokens"
                    tone="neutral"
                    value={formatCompactNumber(adminWorkspace.workspace.dailyTokenLimit)}
                  />
                </MetricGrid>
                <ProgressBar
                  detail={`${formatMoney(adminWorkspace.usageSummary?.settledCostCents ?? 0)} settled so far`}
                  label="Budget posture"
                  tone={adminWorkspace.workspace.status === "active" ? "primary" : "warning"}
                  value={
                    adminWorkspace.workspace.dailyBudgetCents > 0
                      ? (adminWorkspace.usageSummary?.settledCostCents ?? 0) /
                        adminWorkspace.workspace.dailyBudgetCents
                      : 0
                  }
                />
                <Label>Daily budget (cents)</Label>
                <Field
                  keyboardType="numeric"
                  onChangeText={setWorkspaceBudgetCents}
                  value={workspaceBudgetCents}
                />
                <Label>Daily token limit</Label>
                <Field
                  keyboardType="numeric"
                  onChangeText={setWorkspaceTokenLimit}
                  value={workspaceTokenLimit}
                />
                <InlineRow>
                  <ActionButton
                    onPress={() => setWorkspaceStatus("active")}
                    tone={workspaceStatus === "active" ? "primary" : "secondary"}
                  >
                    Set active
                  </ActionButton>
                  <ActionButton
                    onPress={() => setWorkspaceStatus("suspended")}
                    tone={workspaceStatus === "suspended" ? "danger" : "secondary"}
                  >
                    Set suspended
                  </ActionButton>
                </InlineRow>
                {adminMessage ? <Muted>{adminMessage}</Muted> : null}
                <ActionButton
                  disabled={savingControls}
                  onPress={() => void saveWorkspaceControls()}
                >
                  {savingControls ? "Saving..." : "Save workspace controls"}
                </ActionButton>
              </>
            ) : (
              <Muted>Workspace admin controls are unavailable for this account or workspace.</Muted>
            )}
          </Card>
        </>
      ) : null}

      {providerSectionOpen ? (
        <>
          <Card>
            <Heading>Provider rollout posture</Heading>
            <Muted>
              Runtime mode, rollout gates, credential posture, and billing truth show up here
              before anyone spends real tokens.
            </Muted>
            <Divider />
            <InlineRow>
              <Pill tone={runtimeMode === "live" ? "success" : "warning"}>
                {getRuntimeModeLabel(runtimeMode)}
              </Pill>
              <Pill tone={providerRolloutSummary.callableNow > 0 ? "success" : "neutral"}>
                {providerRolloutSummary.callableNow} callable now
              </Pill>
              <Pill tone={providerRolloutSummary.stagedOff > 0 ? "primary" : "neutral"}>
                {providerRolloutSummary.stagedOff} staged off
              </Pill>
            </InlineRow>
            <MetricGrid>
              <MetricCard
                detail="Ready for live requests right now"
                label="Callable"
                tone={providerRolloutSummary.callableNow > 0 ? "success" : "neutral"}
                value={formatCompactNumber(providerRolloutSummary.callableNow)}
              />
              <MetricCard
                detail="Keys or platform credentials present"
                label="Credential ready"
                tone={providerRolloutSummary.credentialReady > 0 ? "primary" : "neutral"}
                value={formatCompactNumber(providerRolloutSummary.credentialReady)}
              />
              <MetricCard
                detail="Providers that only run with workspace BYOK"
                label="BYOK only"
                tone={providerRolloutSummary.byokOnly > 0 ? "warning" : "neutral"}
                value={formatCompactNumber(providerRolloutSummary.byokOnly)}
              />
            </MetricGrid>
            {providerCatalog.map((provider) => (
              <Card compact key={provider.modelId}>
                <InlineRow>
                  <Pill tone="primary">{provider.providerId}</Pill>
                  <Pill tone={getProviderStatusTone(provider.status)}>
                    {getProviderAvailabilityLabel(provider.readiness)}
                  </Pill>
                  <Pill tone={provider.readiness.rolloutEnabled ? "success" : "neutral"}>
                    {getProviderRolloutLabel(provider.readiness)}
                  </Pill>
                  <Pill tone={getProviderAvailabilityTone(provider.readiness)}>
                    {getProviderRequestPathLabel(provider.readiness.requestPath)}
                  </Pill>
                </InlineRow>
                <Heading level={3}>{provider.label}</Heading>
                <Muted>{getProviderActionLabel(provider.readiness)}</Muted>
                <Muted>
                  {getProviderCredentialPostureLabel(provider)} · {getProviderCredentialSourceLabel(provider.credentialSource)} ·{" "}
                  {getProviderBillingPostureLabel(provider.readiness)}
                </Muted>
                <Muted>
                  BYOK {provider.readiness.workspaceByokAvailable ? "ready" : "missing"} · Platform key{" "}
                  {provider.readiness.environmentManagedAvailable ? "ready" : "missing"}
                </Muted>
              </Card>
            ))}
            {!providerCatalog.length ? <Muted>No provider catalog data yet.</Muted> : null}
          </Card>

          <Card>
            <Heading>Provider keys</Heading>
            <Muted>
              Use workspace-scoped keys when billing and policy must follow the project, not the
              platform default.
            </Muted>
            <Divider />
            {providerKeysQuery.error instanceof Error ? (
              <Muted>{providerAccessMessage}</Muted>
            ) : (
              <>
                <Label>Label</Label>
                <Field onChangeText={setProviderLabel} value={providerLabel} />
                <Label>Provider ID</Label>
                <Field autoCapitalize="none" onChangeText={setProviderId} value={providerId} />
                <Label>Secret</Label>
                <Field
                  autoCapitalize="none"
                  onChangeText={setProviderSecret}
                  secureTextEntry
                  value={providerSecret}
                />
                {providerActionMessage ? <Muted>{providerActionMessage}</Muted> : null}
                <ActionButton
                  disabled={providerActionKeyId !== null}
                  onPress={() => void saveProviderKey()}
                >
                  {providerActionKeyId === "save" ? "Saving..." : "Save provider key"}
                </ActionButton>
                {providerKeys.map((key) => (
                  <Card compact key={key.id}>
                    <InlineRow>
                      <Pill tone="primary">{key.providerId}</Pill>
                      <Pill tone="neutral">{key.secretHint}</Pill>
                    </InlineRow>
                    <Heading level={3}>{key.label}</Heading>
                    <Muted>Updated {formatRelativeTime(key.updatedAt)}</Muted>
                    <ActionButton
                      disabled={providerActionKeyId !== null}
                      onPress={() => void revokeProviderKey(key.id)}
                      tone="danger"
                    >
                      {providerActionKeyId === key.id ? "Revoking..." : "Revoke key"}
                    </ActionButton>
                  </Card>
                ))}
                {!providerKeys.length ? (
                  <Muted>No provider keys saved for this workspace.</Muted>
                ) : null}
              </>
            )}
          </Card>
        </>
      ) : null}

      {notificationSectionOpen ? (
        <>
          <Card>
            <Heading>Notification devices</Heading>
            <Muted>
              Keep this phone registered so completed jobs and failures can reopen the exact workspace context.
            </Muted>
            <Divider />
            <InlineRow>
              <Pill tone={toneForRegistrationStatus(effectiveNotificationStatus)}>
                {effectiveNotificationStatus}
              </Pill>
              <Pill tone="neutral">{effectiveNotificationRegistration.tokenHint ?? "no token hint"}</Pill>
            </InlineRow>
            {effectiveNotificationMessage ? (
              <Muted>{effectiveNotificationMessage}</Muted>
            ) : null}
            {effectiveNotificationRegistration.updatedAt ? (
              <Muted>Updated {formatRelativeTime(effectiveNotificationRegistration.updatedAt)}</Muted>
            ) : null}
            <InlineRow>
              <ActionButton onPress={() => void retryCurrentDeviceRegistration()} tone="secondary">
                Retry push sync
              </ActionButton>
              <ActionButton onPress={() => void disconnectCurrentDevice()} tone="secondary">
                Disconnect
              </ActionButton>
            </InlineRow>
            {currentDeviceRecord ? (
              <Card compact variant="subtle">
                <InlineRow>
                  <Pill tone="primary">{currentDeviceRecord.platform}</Pill>
                  <Pill tone={currentDeviceRecord.revokedAt ? "danger" : "success"}>
                    {currentDeviceRecord.revokedAt ? "revoked by provider" : "current device"}
                  </Pill>
                </InlineRow>
                <Heading level={3}>{currentDeviceRecord.pushTokenHint}</Heading>
                <Muted>{currentDeviceRecord.workspaceId ?? "not pinned to a workspace"}</Muted>
                <Muted>Last seen {formatRelativeTime(currentDeviceRecord.updatedAt)}</Muted>
              </Card>
            ) : null}
            {notificationDevices.filter((device) => device.deviceId !== deviceId).map((device) => (
              <Card compact key={device.id}>
                <InlineRow>
                  <Pill tone="primary">{device.platform}</Pill>
                  <Pill tone={device.revokedAt ? "danger" : "success"}>
                    {device.revokedAt ? "revoked" : "active"}
                  </Pill>
                </InlineRow>
                <Heading level={3}>{device.pushTokenHint}</Heading>
                <Muted>{device.workspaceId ?? "device not tied to a workspace"}</Muted>
              </Card>
            ))}
            {!notificationDevices.length ? (
              <Muted>No registered notification devices yet.</Muted>
            ) : null}
            <ActionButton
              onPress={() =>
                void Promise.all([
                  queryClient.invalidateQueries({ queryKey: ["notificationDevices"] }),
                  workspaceId
                    ? queryClient.invalidateQueries({ queryKey: ["notificationDeliveries", workspaceId] })
                    : Promise.resolve(),
                ])
              }
              tone="secondary"
            >
              Refresh devices
            </ActionButton>
          </Card>

          <Card>
            <Heading>Recent push attempts</Heading>
            <Muted>
              Recent push attempts stay visible for the selected workspace and this phone, so failures are easier to explain and retry safely.
            </Muted>
            <Divider />
            {notificationDeliveries ? (
              <>
                <MetricGrid>
                  <MetricCard
                    label="Workspace deliveries"
                    tone="primary"
                    value={workspaceDeliveries.length}
                  />
                  <MetricCard
                    label="This device"
                    tone="success"
                    value={currentDeviceDeliveries.length}
                  />
                </MetricGrid>
                <SectionTitle
                  eyebrow="Workspace"
                  title="Recent deliveries"
                  detail="Latest push attempts for the active workspace."
                />
                {workspaceDeliveries.slice(0, 4).map((delivery) => (
                  <Card compact key={delivery.delivery.id}>
                    <InlineRow>
                      <Pill tone={toneForDeliveryStatus(delivery.delivery.status)}>
                        {labelForDeliveryStatus(delivery.delivery.status)}
                      </Pill>
                      <Pill tone="neutral">{delivery.delivery.attemptCount} attempts</Pill>
                    </InlineRow>
                    <Heading level={3}>{delivery.notification.title}</Heading>
                    <Muted>{delivery.notification.body}</Muted>
                    <Muted>{describeDeliveryStatus(delivery.delivery.status)}</Muted>
                    <Muted>
                      {delivery.device.platform} device {delivery.device.pushTokenHint}
                    </Muted>
                    <Muted>
                      {delivery.delivery.lastAttemptAt
                        ? `Last attempt ${formatRelativeTime(delivery.delivery.lastAttemptAt)}`
                        : "No attempt recorded yet."}
                    </Muted>
                    {delivery.delivery.lastError ? (
                      <Muted>{delivery.delivery.lastError}</Muted>
                    ) : null}
                    {delivery.attempts.slice(0, 2).map((attempt) => (
                      <Card compact key={attempt.id}>
                        <InlineRow>
                          <Pill tone={toneForDeliveryStatus(attempt.outcome)}>
                            {labelForAttemptOutcome(attempt.outcome)}
                          </Pill>
                          <Pill tone="neutral">{attempt.provider}</Pill>
                        </InlineRow>
                        <Muted>
                          {attempt.requestId
                            ? `Provider ticket ${attempt.requestId}`
                            : "No provider ticket id"}
                        </Muted>
                        <Muted>{formatRelativeTime(attempt.startedAt)}</Muted>
                        {attempt.errorMessage ? <Muted>{attempt.errorMessage}</Muted> : null}
                      </Card>
                    ))}
                  </Card>
                ))}
                {!workspaceDeliveries.length ? (
                  <Muted>No workspace delivery history yet.</Muted>
                ) : null}
                <SectionTitle
                  eyebrow="Device"
                  title="This phone"
                  detail="Push attempts targeted at the current signed-in device session."
                />
                {currentDeviceDeliveries.slice(0, 4).map((delivery) => (
                  <Card compact key={delivery.delivery.id}>
                    <InlineRow>
                      <Pill tone={toneForDeliveryStatus(delivery.delivery.status)}>
                        {labelForDeliveryStatus(delivery.delivery.status)}
                      </Pill>
                      <Pill tone="neutral">{delivery.delivery.attemptCount} attempts</Pill>
                    </InlineRow>
                    <Heading level={3}>{delivery.notification.title}</Heading>
                    <Muted>{delivery.notification.body}</Muted>
                    <Muted>{describeDeliveryStatus(delivery.delivery.status)}</Muted>
                    <Muted>{delivery.delivery.lastError ?? delivery.device.pushTokenHint}</Muted>
                    <Muted>{formatRelativeTime(delivery.notification.createdAt)}</Muted>
                  </Card>
                ))}
                {!currentDeviceDeliveries.length ? (
                  <Muted>No device delivery history yet.</Muted>
                ) : null}
              </>
            ) : (
              <Muted>
                {notificationDeliveriesQuery.error instanceof Error
                  ? notificationDeliveriesQuery.error.message
                  : "Delivery history loads when a workspace is selected."}
              </Muted>
            )}
          </Card>
        </>
      ) : null}

      {securitySectionOpen ? (
        <>
          <Card>
            <Heading>Live provider rollout</Heading>
            <Muted>
              This checklist is the operator view for whether the deployed environment can safely
              carry real provider traffic.
            </Muted>
            <Divider />
            {runtimePosture ? (
              <>
                <InlineRow>
                  <Pill tone={getActivationStatusTone(runtimePosture.activation)}>
                    {getActivationStatusLabel(runtimePosture.activation)}
                  </Pill>
                  <Pill tone={runtimePosture.runtimeMode === "live" ? "success" : "warning"}>
                    {getRuntimeModeLabel(runtimePosture.runtimeMode)}
                  </Pill>
                  <Pill tone={getLiveProviderTrafficTone(runtimePosture.liveProviderTraffic)}>
                    {getLiveProviderTrafficLabel(runtimePosture.liveProviderTraffic)}
                  </Pill>
                  <Pill
                    tone={
                      runtimePosture.rollout.imageReferenceMode === "digest"
                        ? "success"
                        : runtimePosture.rollout.imageReferenceMode === "tag"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {getImageReferenceModeLabel(runtimePosture.rollout.imageReferenceMode)}
                  </Pill>
                </InlineRow>
                <MetricGrid>
                  <MetricCard
                    detail={`${runtimePosture.activation.managedProviderCount} platform · ${runtimePosture.activation.workspaceByokProviderCount} BYOK`}
                    label="Live providers"
                    tone={getActivationStatusTone(runtimePosture.activation)}
                    value={`${runtimePosture.activation.liveCallableProviderCount} callable`}
                  />
                  <MetricCard
                    detail={`High, critical, and blocking actions in the last ${runtimePosture.activation.riskSummary.windowHours} hours.`}
                    label="Risk review"
                    tone={
                      runtimePosture.activation.riskSummary.highOrHigherCount > 0 ||
                      runtimePosture.activation.riskSummary.blockingActions > 0
                        ? "warning"
                        : "success"
                    }
                    value={`${runtimePosture.activation.riskSummary.highOrHigherCount} high+ · ${runtimePosture.activation.riskSummary.blockingActions} blocking`}
                  />
                  <MetricCard
                    detail={runtimePosture.liveProviderTraffic.useVpcConnector ? "VPC connector attached" : "No VPC connector in the provider path"}
                    label="Provider path"
                    tone={getLiveProviderTrafficTone(runtimePosture.liveProviderTraffic)}
                    value={`${runtimePosture.liveProviderTraffic.service} · ${getWorkerVpcEgressLabel(
                      runtimePosture.liveProviderTraffic.useVpcConnector,
                      runtimePosture.liveProviderTraffic.vpcEgress,
                    )}`}
                  />
                  <MetricCard
                    detail={`Worker connector ${runtimePosture.rollout.workerUseVpcConnector ? "on" : "off"}`}
                    label="Worker egress"
                    tone={
                      runtimePosture.rollout.workerUseVpcConnector &&
                      runtimePosture.rollout.workerVpcEgress === "private-ranges-only"
                        ? "warning"
                        : "neutral"
                    }
                    value={getWorkerVpcEgressLabel(
                      runtimePosture.rollout.workerUseVpcConnector,
                      runtimePosture.rollout.workerVpcEgress,
                    )}
                  />
                  <MetricCard
                    detail={`API egress ${runtimePosture.rollout.apiVpcEgress}`}
                    label="Cloud NAT"
                    tone={runtimePosture.rollout.cloudNatEnabled ? "success" : "warning"}
                    value={runtimePosture.rollout.cloudNatEnabled ? "Enabled" : "Disabled"}
                  />
                  <MetricCard
                    detail="Deploy scripts set this at rollout time."
                    label="Image refs"
                    tone={
                      runtimePosture.rollout.imageReferenceMode === "digest"
                        ? "success"
                        : runtimePosture.rollout.imageReferenceMode === "tag"
                          ? "warning"
                          : "neutral"
                    }
                    value={getImageReferenceModeLabel(runtimePosture.rollout.imageReferenceMode)}
                  />
                </MetricGrid>
                {runtimePosture.activation.blockers.length ? (
                  <>
                    <Divider />
                    <SectionTitle
                      eyebrow="Blockers"
                      title="Fix before live mode"
                      detail="These conditions currently prevent a safe live-provider rollout."
                    />
                    {runtimePosture.activation.blockers.map((item) => (
                      <Card compact key={item.code}>
                        <InlineRow>
                          <Pill tone={getActivationItemTone("blocker")}>blocking</Pill>
                          <Pill tone="neutral">{item.code.replaceAll("_", " ")}</Pill>
                        </InlineRow>
                        <Muted>{item.summary}</Muted>
                      </Card>
                    ))}
                  </>
                ) : null}
                {runtimePosture.activation.warnings.length ? (
                  <>
                    <Divider />
                    <SectionTitle
                      eyebrow="Warnings"
                      title="Review before rollout"
                      detail="Live traffic can work, but these conditions deserve operator review."
                    />
                    {runtimePosture.activation.warnings.map((item) => (
                      <Card compact key={item.code}>
                        <InlineRow>
                          <Pill tone={getActivationItemTone("warning")}>review</Pill>
                          <Pill tone="neutral">{item.code.replaceAll("_", " ")}</Pill>
                        </InlineRow>
                        <Muted>{item.summary}</Muted>
                      </Card>
                    ))}
                  </>
                ) : null}
                <Divider />
                <SectionTitle
                  eyebrow="Providers"
                  title="Credential posture"
                  detail="Each live provider shows whether this workspace can actually send traffic now."
                />
                {runtimePosture.activation.providers.map((provider) => (
                  <Card compact key={provider.providerId}>
                    <InlineRow>
                      <Pill
                        tone={
                          provider.liveCallable
                            ? "success"
                            : provider.environmentManagedAvailable || provider.workspaceByokAvailable
                              ? "primary"
                              : "warning"
                        }
                      >
                        {provider.liveCallable
                          ? "live ready"
                          : provider.environmentManagedAvailable || provider.workspaceByokAvailable
                            ? "configured"
                            : "needs key"}
                      </Pill>
                      <Pill tone="neutral">{getProviderCredentialSourceLabel(provider.credentialSource)}</Pill>
                    </InlineRow>
                    <Heading level={3}>{getActivationProviderLabel(provider.providerId)}</Heading>
                    <Muted>{provider.summary}</Muted>
                  </Card>
                ))}
                <Muted>{runtimePosture.liveProviderTraffic.summary}</Muted>
              </>
            ) : (
              <Muted>{runtimePostureAccessMessage}</Muted>
            )}
          </Card>

          <Card>
            <Heading>Execution runtime</Heading>
            <Muted>{getExecutionRuntimeDescription(health)}</Muted>
            <Divider />
            <InlineRow>
              <Pill tone={getExecutionPostureTone(health?.execution)}>
                {getExecutionPostureLabel(health?.execution)}
              </Pill>
              <Pill tone={health?.worker === "external" ? "success" : "warning"}>
                {getWorkerModeLabel(health?.worker)}
              </Pill>
              <Pill tone={health?.artifactStore === "gcs" ? "success" : "warning"}>
                {getArtifactStoreLabel(health?.artifactStore)}
              </Pill>
            </InlineRow>
            <MetricGrid>
              <MetricCard
                label="Adapter"
                tone="primary"
                value={getExecutionAdapterLabel(health?.execution.adapterKind)}
              />
              <MetricCard
                label="Executor"
                tone="neutral"
                value={getExecutionExecutorLabel(health?.execution.executorKind)}
              />
              <MetricCard
                label="Database"
                tone={health?.database.remote ? "success" : "warning"}
                value={getDatabaseConnectivityLabel(health?.database)}
              />
              <MetricCard
                label="Egress"
                tone={health?.execution.allowlistEgressSupported ? "success" : "warning"}
                value={health?.execution.allowlistEgressSupported ? "allowlist" : "deny-all only"}
              />
              <MetricCard
                label="Remote service"
                tone={health?.execution.remoteServiceConfigured ? "success" : "warning"}
                value={health?.execution.remoteServiceConfigured ? "configured" : "not ready"}
              />
            </MetricGrid>
            <Muted>{getDatabaseConnectivityDescription(health?.database)}</Muted>
            {healthQuery.error instanceof Error ? <Muted>{healthQuery.error.message}</Muted> : null}
          </Card>

          <Card>
            <Heading>Risk events</Heading>
            <Muted>
              Active policy and abuse signals stay visible here until they are resolved, so
              workspace health is not hidden behind generic failures.
            </Muted>
            <Divider />
            <InlineRow>
              <ActionButton
                onPress={() => setShowRiskHistory(false)}
                size="compact"
                tone={!showRiskHistory ? "primary" : "secondary"}
              >
                Active only
              </ActionButton>
              <ActionButton
                onPress={() => setShowRiskHistory(true)}
                size="compact"
                tone={showRiskHistory ? "primary" : "secondary"}
              >
                Include history
              </ActionButton>
            </InlineRow>
            {selectedRiskEvent ? (
              <Card compact variant="subtle">
                <InlineRow>
                  <Pill tone={toneForSeverity(selectedRiskEvent.severity)}>{selectedRiskEvent.severity}</Pill>
                  <Pill tone={getRiskEventStatusTone(selectedRiskEvent.status)}>
                    {getRiskEventStatusLabel(selectedRiskEvent.status)}
                  </Pill>
                  <Pill tone="neutral">{selectedRiskEvent.action}</Pill>
                </InlineRow>
                <Heading level={3}>{selectedRiskEvent.reason}</Heading>
                <Muted>{formatRelativeTime(selectedRiskEvent.createdAt)}</Muted>
                <Muted>{getRiskEventAcknowledgementLabel(selectedRiskEvent)}</Muted>
                {selectedRiskEvent.resolutionNote ? <Muted>{selectedRiskEvent.resolutionNote}</Muted> : null}
                <Divider />
                <Label>Optional note</Label>
                <Field
                  onChangeText={setRiskResolutionNote}
                  placeholder="Short resolution note"
                  maxLength={120}
                  value={riskResolutionNote}
                />
                {riskActionMessage ? <Muted>{riskActionMessage}</Muted> : null}
                <ActionButton
                  disabled={riskActionInFlight || selectedRiskEvent.status === "resolved"}
                  onPress={() => void acknowledgeSelectedRiskEvent()}
                  tone={
                    selectedRiskEvent.status === "open"
                      ? "secondary"
                      : selectedRiskEvent.status === "acknowledged"
                        ? "secondary"
                        : "secondary"
                  }
                >
                  {riskActionInFlight
                    ? "Saving..."
                    : selectedRiskEvent.status === "resolved"
                      ? "Already resolved"
                      : selectedRiskEvent.status === "acknowledged"
                      ? "Update acknowledgment"
                      : "Acknowledge event"}
                </ActionButton>
                <ActionButton
                  disabled={riskActionInFlight}
                  onPress={() => void resolveSelectedRiskEvent()}
                  tone={selectedRiskEvent.status === "resolved" ? "secondary" : "primary"}
                >
                  {riskActionInFlight
                    ? "Saving..."
                    : selectedRiskEvent.status === "resolved"
                      ? "Update resolution"
                      : "Mark resolved"}
                </ActionButton>
              </Card>
            ) : null}
            {riskEvents.map((event) => (
              <Card compact key={event.id}>
                <InlineRow>
                  <Pill tone={toneForSeverity(event.severity)}>{event.severity}</Pill>
                  <Pill tone={getRiskEventStatusTone(event.status)}>
                    {getRiskEventStatusLabel(event.status)}
                  </Pill>
                  <Pill tone="neutral">{event.action}</Pill>
                </InlineRow>
                <Heading level={3}>{event.reason}</Heading>
                <Muted>{formatRelativeTime(event.createdAt)}</Muted>
                <Muted>{getRiskEventAcknowledgementLabel(event)}</Muted>
                {event.resolutionNote ? <Muted>{event.resolutionNote}</Muted> : null}
                <ActionButton
                  onPress={() => {
                    setSelectedRiskEventId(event.id);
                    setRiskResolutionNote(event.resolutionNote ?? "");
                  }}
                  tone={selectedRiskEvent?.id === event.id ? "primary" : "secondary"}
                >
                  {selectedRiskEvent?.id === event.id ? "Selected" : "Review"}
                </ActionButton>
              </Card>
            ))}
            {!riskEvents.length ? (
              <Muted>
                {showRiskHistory
                  ? "No risk events recorded yet."
                  : "No active risk events right now. Include history to review resolved items."}
              </Muted>
            ) : null}
          </Card>
        </>
      ) : null}

      <Card>
        <Heading>Account</Heading>
        <Muted>Sign out clears the local session and revokes this device registration.</Muted>
        <Divider />
        <Muted>{meQuery.data?.user.email}</Muted>
        <ActionButton onPress={() => void signOut()} tone="danger">
          Sign out
        </ActionButton>
      </Card>
    </Screen>
  );
}
