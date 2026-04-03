import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, Share, Text, View } from "react-native";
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
  useThemeStyles,
} from "../../src/components/primitives";
import { Feather } from "@expo/vector-icons";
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
import { buildMoreLaneOptions, type MoreLane } from "../../src/lib/more-lanes";
import { normalizeNotificationRegistrationState } from "../../src/lib/notification-registration";
import { resolveNotificationRoute } from "../../src/lib/notification-routing";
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
  buildUsageHeadline,
  buildUsageSettlementSummary,
  calculateUsageProgress,
  describeUsageSettlement,
  formatCurrencyCents,
  getBillingAccessLabel,
  getBillingLaneLabel,
  getBillingLaunchLabel,
  getBillingStatusLabel,
  getBillingSummaryTone,
  getThresholdTone,
} from "../../src/lib/usage";
import { getAuthLegalLinks, getAuthMethodLabel, getAuthPostureSummary } from "../../src/lib/auth";
import { getWorkspaceAccessBanner } from "../../src/lib/access-states";
import { trackActivationCheckpoint } from "../../src/lib/activation-events";
import { aiDisclosureStore, isAiDisclosureRequired } from "../../src/lib/ai-disclosure";
import {
  buildSupportIssueBrief,
  getSupportDeliverySummary,
  getSupportFallbackDetail,
  getSupportPostureDetail,
  getSupportPostureLabel,
  getSupportPostureSummary,
  openSupportIssueDraft,
  shareSupportIssueNote,
} from "../../src/lib/support-and-feedback";
import { buildMoreQuickActions } from "../../src/lib/more-quick-actions";
import {
  assessStartupTiming,
  buildStartupDiagnosticsSnapshot,
  useStartupMetricsStore,
} from "../../src/lib/startup-metrics";
import { getSurfaceErrorSummary } from "../../src/lib/surface-feedback";
import { useScreenActive } from "../../src/lib/use-screen-active";
import {
  describeWorkspaceBillingControlDraft,
  parseRequiredWholeNumberField,
  validateWorkspaceBillingControlDraft,
} from "../../src/lib/workspace-billing-controls";
import { useSessionStore } from "../../src/state/session";
import { useThemeStore } from "../../src/theme/store";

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

function labelForThemeMode(mode: "cypherpunk" | "dark" | "light" | "reader") {
  switch (mode) {
    case "light":
      return "Light";
    case "dark":
      return "Dark";
    case "cypherpunk":
      return "Cypherpunk";
    case "reader":
      return "Reader";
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
    return "Delivery failed and needs review or another attempt.";
  }
  return "Delivery was confirmed by the provider.";
}

export default function MoreScreen() {
  const queryClient = useQueryClient();
  const apiBaseUrl = useSessionStore((state) => state.apiBaseUrl);
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("more");
  const clearSession = useSessionStore((state) => state.clearSession);
  const authMethod = useSessionStore((state) => state.authMethod);
  const notificationRegistration = useSessionStore((state) => state.notificationRegistration);
  const setCurrentWorkspaceId = useSessionStore((state) => state.setCurrentWorkspaceId);
  const deviceId = useSessionStore((state) => state.deviceId);
  const requestNotificationRegistrationSync = useSessionStore((state) => state.requestNotificationRegistrationSync);
  const setNotificationRegistration = useSessionStore((state) => state.setNotificationRegistration);
  const setUser = useSessionStore((state) => state.setUser);
  const themeMode = useThemeStore((state) => state.mode);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);

  const [activePanel, setActivePanel] = useState<MoreLane | "support" | "usage" | null>(null);
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [providerLabel, setProviderLabel] = useState("Workspace OpenAI Key");
  const [providerId, setProviderId] = useState("openai");
  const [providerSecret, setProviderSecret] = useState("");
  const [providerActionKeyId, setProviderActionKeyId] = useState<string | null>(null);
  const [providerActionMessage, setProviderActionMessage] = useState<string | null>(null);
  const [workspaceBudgetCents, setWorkspaceBudgetCents] = useState("");
  const [workspaceTokenLimit, setWorkspaceTokenLimit] = useState("");
  const [workspaceManagedCredits, setWorkspaceManagedCredits] = useState("");
  const [workspaceLowCreditWarning, setWorkspaceLowCreditWarning] = useState("");
  const [workspacePlanId, setWorkspacePlanId] = useState<"beta_byok" | "pilot_managed" | "team_managed" | "enterprise">("beta_byok");
  const [workspaceBillingStatus, setWorkspaceBillingStatus] = useState<"beta" | "active" | "past_due" | "restricted">("beta");
  const [workspaceStatus, setWorkspaceStatus] = useState<"active" | "suspended">("active");
  const [stepUpMessage, setStepUpMessage] = useState<string | null>(null);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [supportMessage, setSupportMessage] = useState<string | null>(null);
  const [supportMailUnavailable, setSupportMailUnavailable] = useState(false);
  const [savingControls, setSavingControls] = useState(false);
  const [showRiskHistory, setShowRiskHistory] = useState(false);
  const [selectedRiskEventId, setSelectedRiskEventId] = useState<string | null>(null);
  const [riskResolutionNote, setRiskResolutionNote] = useState("");
  const [riskActionMessage, setRiskActionMessage] = useState<string | null>(null);
  const [riskActionInFlight, setRiskActionInFlight] = useState(false);
  const [deleteAccountConfirmation, setDeleteAccountConfirmation] = useState("");
  const [deleteAccountMessage, setDeleteAccountMessage] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [providerDisclosureStatus, setProviderDisclosureStatus] = useState<Record<string, boolean>>({});
  const legalLinks = getAuthLegalLinks(apiBaseUrl);

  const meQuery = useQuery({
    enabled: screenActive,
    queryFn: () => api.fetchMe(),
    queryKey: ["me"],
    staleTime: 30_000,
  });
  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId) && activePanel === "activity",
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 20 }),
    queryKey: ["jobs", workspaceId, "more"],
    staleTime: 30_000,
  });
  const usageQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId) && activePanel === "usage",
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId, "more"],
    staleTime: 30_000,
  });
  const notificationsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId) && activePanel === "activity",
    queryFn: () => api.fetchNotifications(workspaceId),
    queryKey: ["notifications", workspaceId],
    staleTime: 30_000,
  });
  const adminWorkspaceQuery = useQuery({
    enabled: screenActive && activePanel === "workspace" && Boolean(workspaceId),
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
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 30_000,
  });
  const providerKeysQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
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
    enabled: screenActive && activePanel === "device" && Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
    staleTime: 30_000,
  });
  const notificationDeliveriesQuery = useQuery({
    enabled: screenActive && activePanel === "device" && Boolean(workspaceId),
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
    enabled: screenActive && Boolean(workspaceId),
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
    enabled: screenActive && Boolean(workspaceId),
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
    setWorkspaceManagedCredits(String(adminWorkspaceQuery.data.workspace.managedCreditBalanceCents));
    setWorkspaceLowCreditWarning(String(adminWorkspaceQuery.data.workspace.lowCreditWarningCents));
    setWorkspacePlanId(adminWorkspaceQuery.data.workspace.planId);
    setWorkspaceBillingStatus(adminWorkspaceQuery.data.workspace.billingStatus);
    setWorkspaceStatus(adminWorkspaceQuery.data.workspace.status);
  }, [adminWorkspaceQuery.data?.workspace]);

  const currentWorkspace =
    meQuery.data?.workspaces.find((workspace) => workspace.id === workspaceId) ?? null;
  const accessBanner = getWorkspaceAccessBanner({
    billingStatus: adminWorkspaceQuery.data?.workspace.billingStatus ?? null,
    planId: adminWorkspaceQuery.data?.workspace.planId ?? currentWorkspace?.planId ?? null,
    status: adminWorkspaceQuery.data?.workspace.status ?? currentWorkspace?.status ?? null,
  });
  const otherWorkspaces = useMemo(
    () => (meQuery.data?.workspaces ?? []).filter((workspace) => workspace.id !== workspaceId),
    [meQuery.data?.workspaces, workspaceId],
  );
  const providerCatalog = providerCatalogQuery.data?.providers ?? [];
  const providerRolloutSummary = summarizeProviderCatalog(providerCatalog);
  const providerKeys = providerKeysQuery.data?.providerKeys ?? [];
  const notificationDevices = notificationDevicesQuery.data?.devices ?? [];
  const currentDeviceRecord = notificationDevices.find((device) => device.deviceId === deviceId) ?? null;
  const notificationDeliveries = notificationDeliveriesQuery.data ?? null;
  const workspaceDeliveries = notificationDeliveries?.workspaceDeliveries ?? [];
  const currentDeviceDeliveries = notificationDeliveries?.currentDeviceDeliveries ?? [];
  const runtimeMode = providerCatalogQuery.data?.runtimeMode ?? runtimePostureQuery.data?.runtimeMode ?? "mock";
  const usageSummary = overviewQuery.data?.usageSummary ?? null;
  const detailedUsage = usageQuery.data ?? null;
  const usageProgress = calculateUsageProgress(detailedUsage?.summary ?? null);
  const usageHeadline = buildUsageHeadline(detailedUsage?.summary ?? null, detailedUsage?.thresholds ?? null);
  const usageSettlementSummary = buildUsageSettlementSummary(detailedUsage?.reconciliation ?? null);
  const usageSettlementDetail = describeUsageSettlement(detailedUsage?.summary ?? null, detailedUsage?.reconciliation ?? null);
  const jobs = jobsQuery.data?.jobs ?? [];
  const finishedJobs = jobs.filter((job) => ["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(job.status));
  const launcherUnreadCount = overviewQuery.data?.notifications.length ?? 0;
  const inboxNotifications = useMemo(
    () => sortInboxNotifications(notificationsQuery.data?.notifications ?? []),
    [notificationsQuery.data?.notifications],
  );
  const archivedNotifications = inboxNotifications.filter((notification) => Boolean(notification.readAt));
  const unreadNotifications = inboxNotifications.filter((notification) => !notification.readAt);

  useEffect(() => {
    let cancelled = false;

    const disclosureProviders = providerCatalog
      .filter((provider) =>
        isAiDisclosureRequired({
          providerId: provider.providerId,
          requestPath: provider.readiness.requestPath,
        }),
      )
      .map((provider) => ({
        label: provider.label,
        providerId: provider.providerId,
      }))
      .filter(
        (provider, index, list) =>
          list.findIndex((candidate) => candidate.providerId === provider.providerId) === index,
      );

    if (!workspaceId || disclosureProviders.length === 0) {
      setProviderDisclosureStatus((current) => {
        // Only update if not already empty — avoids triggering an infinite re-render
        if (Object.keys(current).length === 0) return current;
        return {};
      });
      return () => {
        cancelled = true;
      };
    }

    void Promise.all(
      disclosureProviders.map(async (provider) => [
        provider.providerId,
        await aiDisclosureStore.hasAcknowledged(workspaceId, provider.providerId),
      ] as const),
    ).then((entries) => {
      if (!cancelled) {
        setProviderDisclosureStatus(Object.fromEntries(entries));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [providerCatalog, workspaceId]);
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
  const supportIssueContext = useMemo(
    () =>
      ({
        billingChannelLabel: getBillingChannelLabel(),
        currentWorkspaceBillingStatus: adminWorkspaceQuery.data?.workspace.billingStatus ?? null,
        currentWorkspaceId: workspaceId,
        currentWorkspaceName: currentWorkspace?.name ?? overviewQuery.data?.workspace.name ?? null,
        currentWorkspacePlanId: adminWorkspaceQuery.data?.workspace.planId ?? null,
        currentWorkspaceStatus: overviewQuery.data?.workspace.status ?? null,
        deviceId,
        notificationRegistrationStatus: effectiveNotificationRegistration.status,
        releaseChannelLabel: getReleaseChannelLabel(),
        routeLabel: "/(tabs)/more",
        runtimeModeLabel: getRuntimeModeLabel(runtimeMode),
        riskEventCount: riskEvents.length,
        screenLabel: "More",
        unreadCount: launcherUnreadCount,
      }) as const,
    [
      adminWorkspaceQuery.data?.workspace.billingStatus,
      adminWorkspaceQuery.data?.workspace.planId,
      currentWorkspace?.name,
      deviceId,
      effectiveNotificationRegistration.status,
      launcherUnreadCount,
      overviewQuery.data?.workspace.name,
      overviewQuery.data?.workspace.status,
      riskEvents.length,
      runtimeMode,
      workspaceId,
    ],
  );
  const selectedRiskEvent =
    riskEvents.find((event) => event.id === selectedRiskEventId) ?? riskEvents[0] ?? null;
  const activityErrorSummary =
    notificationsQuery.error != null
      ? getSurfaceErrorSummary(notificationsQuery.error)
      : jobsQuery.error != null
        ? getSurfaceErrorSummary(jobsQuery.error)
        : null;
  const laneOptions = useMemo(
    () =>
      buildMoreLaneOptions({
        alternateWorkspaceCount: otherWorkspaces.length,
        currentDeviceDeliveryCount: currentDeviceDeliveries.length,
        currentWorkspaceStatus: currentWorkspace?.status ?? null,
        deviceStatus: effectiveNotificationRegistration.status,
        executionPostureLabel: getExecutionPostureLabel(runtimePosture?.execution),
        executionPostureTone: getExecutionPostureTone(runtimePosture?.execution),
        providerCallableNowCount: providerRolloutSummary.callableNow,
        providerSavedKeyCount: providerKeys.length,
        riskEventCount: riskEvents.length,
        runtimeModeLabel: getRuntimeModeLabel(runtimeMode),
        unreadCount: launcherUnreadCount,
      }),
    [
      currentDeviceDeliveries.length,
      currentWorkspace?.status,
      effectiveNotificationRegistration.status,
      runtimePosture?.execution,
      launcherUnreadCount,
      otherWorkspaces.length,
      providerKeys.length,
      providerRolloutSummary.callableNow,
      riskEvents.length,
      runtimeMode,
    ],
  );
  const quickActions = useMemo(
    () =>
      buildMoreQuickActions({
        canAccessControlCenter:
          meQuery.data?.user.role === "owner" || meQuery.data?.user.role === "operator",
        riskEventCount: riskEvents.length,
        settledCostCents: usageSummary?.settledCostCents ?? 0,
        unreadCount: launcherUnreadCount,
        workspaceStatus: currentWorkspace?.status ?? null,
      }),
    [currentWorkspace?.status, launcherUnreadCount, meQuery.data?.user.role, riskEvents.length, usageSummary?.settledCostCents],
  );
  const workspaceControlsPreview = useMemo(() => {
    if (
      !workspaceBudgetCents.trim() ||
      !workspaceTokenLimit.trim() ||
      !workspaceManagedCredits.trim() ||
      !workspaceLowCreditWarning.trim()
    ) {
      return {
        preview: null,
        validationError: "Fill every numeric billing field to preview the workspace billing effect.",
      };
    }

    try {
      const draft = {
        billingStatus: workspaceBillingStatus,
        lowCreditWarningCents: parseRequiredWholeNumberField("Low-credit warning", workspaceLowCreditWarning),
        managedCreditBalanceCents: parseRequiredWholeNumberField("Managed credits", workspaceManagedCredits),
        planId: workspacePlanId,
        status: workspaceStatus,
      };
      validateWorkspaceBillingControlDraft(draft);

      return {
        preview: describeWorkspaceBillingControlDraft(draft),
        validationError: null,
      };
    } catch (error) {
      return {
        preview: null,
        validationError: error instanceof Error ? error.message : "Workspace control preview is unavailable.",
      };
    }
  }, [
    workspaceBillingStatus,
    workspaceLowCreditWarning,
    workspaceManagedCredits,
    workspacePlanId,
    workspaceStatus,
    workspaceBudgetCents,
    workspaceTokenLimit,
  ]);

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

  useEffect(() => {
    if (activePanel !== "workspace" || !workspaceId) {
      return;
    }

    void trackActivationCheckpoint({
      checkpoint: "provider_setup_viewed",
      detail: "Opened workspace access and provider setup.",
      surface: "More",
      workspaceId,
    });
  }, [activePanel, workspaceId]);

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
      await trackActivationCheckpoint({
        checkpoint: "provider_key_saved",
        detail: `Saved a ${providerId} workspace provider key.`,
        surface: "More",
        workspaceId,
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
      const dailyBudgetCents = parseRequiredWholeNumberField("Daily budget", workspaceBudgetCents);
      const dailyTokenLimit = parseRequiredWholeNumberField("Daily token limit", workspaceTokenLimit);
      const managedCreditBalanceCents = parseRequiredWholeNumberField("Managed credits", workspaceManagedCredits);
      const lowCreditWarningCents = parseRequiredWholeNumberField("Low-credit warning", workspaceLowCreditWarning);
      validateWorkspaceBillingControlDraft({
        billingStatus: workspaceBillingStatus,
        lowCreditWarningCents,
        managedCreditBalanceCents,
        planId: workspacePlanId,
        status: workspaceStatus,
      });

      await api.updateWorkspaceControls(workspaceId, {
        billingStatus: workspaceBillingStatus,
        dailyBudgetCents,
        dailyTokenLimit,
        lowCreditWarningCents,
        managedCreditBalanceCents,
        planId: workspacePlanId,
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

  async function deleteAccount() {
    try {
      setDeletingAccount(true);
      setDeleteAccountMessage(null);
      await Promise.all([
        api.deleteAccount(),
        api.revokeCurrentNotificationDevice().catch(() => undefined),
      ]);
      await clearSession("Account deleted.");
      setCurrentWorkspaceId(null);
      setNotificationRegistration({
        message: null,
        status: "idle",
        tokenHint: null,
      });
      setUser(null);
      queryClient.clear();
      router.replace("/sign-in");
    } catch (error) {
      setDeleteAccountMessage(error instanceof Error ? error.message : "Account deletion failed.");
    } finally {
      setDeletingAccount(false);
    }
  }

  async function openSupportMailDraft() {
    setSupportMessage(null);
    setSupportMailUnavailable(false);
    const result = await openSupportIssueDraft({
      input: supportIssueContext,
      openUrl: (href) => Linking.openURL(href),
      trackOpened: () =>
        trackActivationCheckpoint({
          checkpoint: "support.report_opened",
          detail: "Opened the support mail draft from More.",
          surface: "More",
          workspaceId,
        }),
    });
    setSupportMailUnavailable(result.mailUnavailable);
    setSupportMessage(result.message);
  }

  async function shareSupportNote() {
    setSupportMessage(null);
    const result = await shareSupportIssueNote({
      input: supportIssueContext,
      share: (payload) => Share.share(payload),
      trackOpened: () =>
        trackActivationCheckpoint({
          checkpoint: "support.report_opened",
          detail: "Shared the support note from More.",
          surface: "More",
          workspaceId,
        }),
    });
    setSupportMailUnavailable(false);
    setSupportMessage(result.message);
  }

  async function switchWorkspace(nextWorkspaceId: string) {
    if (!nextWorkspaceId || nextWorkspaceId === workspaceId) {
      return;
    }

    setCurrentWorkspaceId(nextWorkspaceId);
    setAdminMessage("Switched workspace. Refreshing this device's workspace data.");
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

  const { tokens } = useThemeStyles();

  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: "flex-end", alignItems: "flex-start", paddingBottom: 48 }}>
        <Card compact variant="subtle">
          <InlineRow>
            <Heading level={3}>More</Heading>
            <Pill tone="neutral">workspace</Pill>
          </InlineRow>
          <Muted>Usage, account, and access controls stay compact here so the main shell can stay focused on work.</Muted>
          <View style={{ gap: 10 }}>
            {quickActions.map((action) => {
              const iconName =
                action.icon === "activity"
                  ? "bar-chart-2"
                  : action.icon === "life-buoy"
                    ? "life-buoy"
                  : action.icon === "shield"
                    ? "shield"
                    : "user";
              const tone =
                action.tone === "danger" ? "danger" : action.tone === "primary" ? "primary" : "secondary";

              return (
                <ListRow
                  key={action.id}
                  accessory={<Pill tone={action.tone}>{action.title}</Pill>}
                  detail={action.detail}
                  leading={<Feather name={iconName} size={16} color={tokens.textMuted} />}
                  onPress={() => {
                    if (action.id === "usage") {
                      setActivePanel("usage");
                      return;
                    }
                    if (action.id === "account") {
                      setActivePanel("workspace");
                      return;
                    }
                    if (action.id === "support") {
                      setActivePanel("support");
                      return;
                    }
                    if (action.id === "control_center") {
                      setActivePanel("security");
                    }
                  }}
                  title={action.title}
                  trailing={
                    <ActionButton
                      onPress={() => {
                        if (action.id === "usage") {
                          setActivePanel("usage");
                          return;
                        }
                        if (action.id === "account") {
                          setActivePanel("workspace");
                          return;
                        }
                        if (action.id === "support") {
                          setActivePanel("support");
                          return;
                        }
                        if (action.id === "control_center") {
                          setActivePanel("security");
                        }
                      }}
                      size="compact"
                      tone={tone}
                    >
                      Open
                    </ActionButton>
                  }
                />
              );
            })}
          </View>
        </Card>

        {accessBanner ? (
          <NoticeCard
            action={
              <ActionButton onPress={() => setActivePanel("workspace")} size="compact" tone="secondary">
                {accessBanner.actionLabel}
              </ActionButton>
            }
            title={accessBanner.title}
            tone={accessBanner.tone}
          >
            {accessBanner.detail}
          </NoticeCard>
        ) : null}
      </View>


      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Settled spend, pending estimates, and billing posture open here as a sheet so More stays consistent."
        onClose={() => setActivePanel(null)}
        title="Usage"
        visible={activePanel === "usage"}
      >
        {usageQuery.isLoading ? (
          <NoticeCard title="Loading usage" tone="primary">
            Pulling settled spend, pending estimates, and billing posture for this workspace.
          </NoticeCard>
        ) : null}
        {usageQuery.error instanceof Error ? (
          <NoticeCard
            action={
              <ActionButton onPress={() => void usageQuery.refetch()} size="compact" tone="secondary">
                Retry usage
              </ActionButton>
            }
            title="Usage unavailable"
            tone="danger"
          >
            {usageQuery.error.message}
          </NoticeCard>
        ) : null}
        {detailedUsage ? (
          <>
            <Card>
              <InlineRow>
                <Pill tone={getThresholdTone(detailedUsage.thresholds?.budgetState ?? "healthy")}>
                  Budget {detailedUsage.thresholds?.budgetState ?? "healthy"}
                </Pill>
                <Pill tone={getThresholdTone(detailedUsage.thresholds?.tokenState ?? "healthy")}>
                  Tokens {detailedUsage.thresholds?.tokenState ?? "healthy"}
                </Pill>
                <Pill tone={getBillingSummaryTone(detailedUsage.billing ?? null)}>
                  {getBillingStatusLabel(detailedUsage.billing ?? null)}
                </Pill>
              </InlineRow>
              <Heading level={2}>{formatCurrencyCents(detailedUsage.summary?.settledCostCents ?? 0)} settled</Heading>
              <Muted>{usageHeadline}</Muted>
              <Muted>{usageSettlementSummary}</Muted>
              <Muted>{usageSettlementDetail}</Muted>
              <ProgressBar
                detail={`${formatCurrencyCents(detailedUsage.summary?.settledCostCents ?? 0)} of ${formatCurrencyCents(detailedUsage.summary?.dailyBudgetCents ?? 0)} budget used`}
                label="Daily budget"
                tone={getThresholdTone(detailedUsage.thresholds?.budgetState ?? "healthy")}
                value={usageProgress.budgetRatio}
              />
              <ProgressBar
                detail={`${formatCompactNumber(detailedUsage.summary?.settledTokens ?? 0)} of ${formatCompactNumber(detailedUsage.summary?.dailyTokenLimit ?? 0)} tokens used`}
                label="Daily tokens"
                tone={getThresholdTone(detailedUsage.thresholds?.tokenState ?? "healthy")}
                value={usageProgress.tokenRatio}
              />
            </Card>

            <Card compact variant="subtle">
              <InlineRow>
                <Pill tone={getBillingSummaryTone(detailedUsage.billing ?? null)}>
                  {detailedUsage.billing?.entitlements.planLabel ?? "Billing"}
                </Pill>
                <Pill tone="neutral">{getBillingLaneLabel(detailedUsage.billing ?? null)}</Pill>
                <Pill
                  tone={
                    detailedUsage.billing?.entitlements.launchStage === "gated"
                      ? "warning"
                      : detailedUsage.billing?.entitlements.launchStage === "beta"
                        ? "primary"
                        : "success"
                  }
                >
                  {getBillingLaunchLabel(detailedUsage.billing ?? null)}
                </Pill>
              </InlineRow>
              <Muted>{getBillingAccessLabel(detailedUsage.billing ?? null)}</Muted>
            </Card>
          </>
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
        detail="Unread alerts, finished work, and recent activity stay together here so activity does not split across separate menu entries."
        onClose={() => setActivePanel(null)}
        title="Activity"
        visible={activePanel === "activity"}
      >
        {notificationsQuery.isLoading || jobsQuery.isLoading ? (
          <NoticeCard title="Loading activity" tone="primary">
            Pulling unread alerts, finished work, and recent activity for this workspace.
          </NoticeCard>
        ) : null}
        {activityErrorSummary ? (
          <NoticeCard
            action={
              <ActionButton
                onPress={() => {
                  void Promise.all([notificationsQuery.refetch(), jobsQuery.refetch()]);
                }}
                size="compact"
                tone="secondary"
              >
                Retry activity
              </ActionButton>
            }
            title={activityErrorSummary.title}
            tone={activityErrorSummary.tone}
          >
            {activityErrorSummary.detail}
          </NoticeCard>
        ) : null}

        <Card compact variant="subtle">
          <MetricGrid>
            <MetricCard label="Unread alerts" tone={unreadNotifications.length > 0 ? "primary" : "neutral"} value={formatCompactNumber(unreadNotifications.length)} />
            <MetricCard label="Finished work" tone={finishedJobs.length > 0 ? "warning" : "neutral"} value={formatCompactNumber(finishedJobs.length)} />
            <MetricCard label="Read alerts" tone={archivedNotifications.length > 0 ? "neutral" : "success"} value={formatCompactNumber(archivedNotifications.length)} />
          </MetricGrid>
        </Card>

        <Card>
          <Heading level={3}>Unread alerts</Heading>
          {unreadNotifications.map((notification) => (
            <Card compact key={notification.id} variant="subtle">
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
              </InlineRow>
            </Card>
          ))}
          {!unreadNotifications.length ? <Muted>No unread alerts right now.</Muted> : null}
        </Card>

        <Card>
          <Heading level={3}>Finished work</Heading>
          {finishedJobs.map((job) => (
            <ListRow
              key={job.id}
              accessory={<Pill tone={getJobStatusTone(job.status)}>{job.status.replaceAll("_", " ")}</Pill>}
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
            <ActionButton onPress={() => void openSupportMailDraft()} size="compact" tone="primary">
              Report issue
            </ActionButton>
            <ActionButton onPress={() => void shareSupportNote()} size="compact" tone="secondary">
              Share note
            </ActionButton>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail={getSupportPostureDetail()}
        onClose={() => setActivePanel(null)}
        title="Support & feedback"
        visible={activePanel === "support"}
      >
        <Card>
          <InlineRow>
            <Pill
              tone={
                supportIssueContext.currentWorkspaceStatus === "suspended"
                  ? "warning"
                  : supportIssueContext.currentWorkspaceBillingStatus === "restricted"
                    ? "danger"
                    : "primary"
              }
            >
              {getSupportPostureLabel({
                currentWorkspaceBillingStatus: supportIssueContext.currentWorkspaceBillingStatus,
                currentWorkspaceStatus: supportIssueContext.currentWorkspaceStatus,
              })}
            </Pill>
            <Pill tone="neutral">{supportIssueContext.releaseChannelLabel}</Pill>
            <Pill tone="neutral">{supportIssueContext.billingChannelLabel}</Pill>
          </InlineRow>
          <Heading level={3}>Support note</Heading>
          <Muted>{getSupportPostureSummary()}</Muted>
          <Muted>{supportIssueContext.currentWorkspaceName ?? "No workspace selected"}</Muted>
          <MetricGrid>
            <MetricCard label="Surface" tone="primary" value={supportIssueContext.screenLabel} />
            <MetricCard label="Route" tone="neutral" value={supportIssueContext.routeLabel} />
            <MetricCard label="Runtime" tone="neutral" value={supportIssueContext.runtimeModeLabel ?? "unknown"} />
            <MetricCard label="Unread" tone={supportIssueContext.unreadCount > 0 ? "warning" : "neutral"} value={formatCompactNumber(supportIssueContext.unreadCount)} />
            <MetricCard label="Risk" tone={supportIssueContext.riskEventCount > 0 ? "warning" : "success"} value={formatCompactNumber(supportIssueContext.riskEventCount)} />
          </MetricGrid>
          <Card compact variant="subtle">
            <Muted>{getSupportDeliverySummary()}</Muted>
            <Muted>{getSupportFallbackDetail()}</Muted>
            <Muted>Add a short description of what happened before you send or share it.</Muted>
          </Card>
          {supportMessage ? <Muted>{supportMessage}</Muted> : null}
          {supportMailUnavailable ? (
            <InlineRow>
              <ActionButton onPress={() => void openSupportMailDraft()} size="compact" tone="secondary">
                Retry mail
              </ActionButton>
              <ActionButton onPress={() => void shareSupportNote()} size="compact" tone="primary">
                Share note
              </ActionButton>
            </InlineRow>
          ) : null}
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
        detail="Workspace switching, access details, account actions, and owner-only settings stay together here."
        onClose={() => setActivePanel(null)}
        title="Workspace & access"
        visible={activePanel === "workspace"}
      >
        <Card>
          <Heading level={3}>Appearance</Heading>
          <ActionButton onPress={toggleTheme} size="compact" tone="secondary">
            Theme: {labelForThemeMode(themeMode)}
          </ActionButton>
        </Card>

        <Card>
          <Heading level={3}>Workspace and app</Heading>
          <Muted>Switch workspaces, keep startup calmness visible, and avoid scattering release or account actions across multiple tabs.</Muted>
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
          <Heading level={3}>Operator-admin workspace controls</Heading>
          <InlineRow>
            <Pill tone="warning">{getReleaseChannelLabel()}</Pill>
            <Pill tone="neutral">{getBillingChannelLabel()}</Pill>
          </InlineRow>
          <Muted>{getReleasePostureSummary()}</Muted>
          <Muted>{getReleasePostureConstraints()}</Muted>
        </Card>

        <Card>
          <Heading level={3}>Access window</Heading>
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
          <Heading level={3}>Operator-admin workspace settings</Heading>
          {adminWorkspaceQuery.error instanceof Error ? (
            <Muted>{adminWorkspaceQuery.error.message}</Muted>
          ) : adminWorkspaceQuery.isLoading ? (
            <Muted>Loading workspace controls...</Muted>
          ) : adminWorkspaceQuery.data ? (
            <>
              <MetricGrid>
                <MetricCard label="Plan" tone="primary" value={adminWorkspaceQuery.data.billing.entitlements.planLabel} />
                <MetricCard label="Daily budget" tone="primary" value={formatMoney(adminWorkspaceQuery.data.workspace.dailyBudgetCents)} />
                <MetricCard label="Daily tokens" tone="neutral" value={formatCompactNumber(adminWorkspaceQuery.data.workspace.dailyTokenLimit)} />
                <MetricCard label="Credits" tone={adminWorkspaceQuery.data.billing.managedCreditState === "blocked" ? "danger" : adminWorkspaceQuery.data.billing.managedCreditState === "warning" ? "warning" : "success"} value={formatMoney(adminWorkspaceQuery.data.billing.managedCreditsRemainingCents)} />
              </MetricGrid>
              <Muted>{adminWorkspaceQuery.data.billing.planNotice}</Muted>
              <ProgressBar
                detail={`${formatMoney(adminWorkspaceQuery.data.usageSummary?.settledCostCents ?? 0)} settled so far`}
                label="Budget posture"
                tone={adminWorkspaceQuery.data.workspace.status === "active" ? "primary" : "warning"}
                value={
                  adminWorkspaceQuery.data.workspace.dailyBudgetCents > 0
                    ? (adminWorkspaceQuery.data.usageSummary?.settledCostCents ?? 0) /
                      adminWorkspaceQuery.data.workspace.dailyBudgetCents
                    : 0
                }
              />
              <Label>Plan</Label>
              <InlineRow>
                <ActionButton onPress={() => setWorkspacePlanId("beta_byok")} size="compact" tone={workspacePlanId === "beta_byok" ? "primary" : "secondary"}>
                  Beta BYOK
                </ActionButton>
                <ActionButton onPress={() => setWorkspacePlanId("pilot_managed")} size="compact" tone={workspacePlanId === "pilot_managed" ? "primary" : "secondary"}>
                  Pilot managed
                </ActionButton>
                <ActionButton onPress={() => setWorkspacePlanId("team_managed")} size="compact" tone={workspacePlanId === "team_managed" ? "primary" : "secondary"}>
                  Team managed
                </ActionButton>
                <ActionButton onPress={() => setWorkspacePlanId("enterprise")} size="compact" tone={workspacePlanId === "enterprise" ? "primary" : "secondary"}>
                  Enterprise hybrid
                </ActionButton>
              </InlineRow>
              <Muted>Beta BYOK keeps live usage on workspace keys only. Pilot, Team, and Enterprise can add managed-provider access while keeping BYOK.</Muted>
              <Label>Daily budget (cents)</Label>
              <Field keyboardType="numeric" onChangeText={setWorkspaceBudgetCents} value={workspaceBudgetCents} />
              <Label>Daily token limit</Label>
              <Field keyboardType="numeric" onChangeText={setWorkspaceTokenLimit} value={workspaceTokenLimit} />
              <Label>Managed credits (cents)</Label>
              <Field keyboardType="numeric" onChangeText={setWorkspaceManagedCredits} value={workspaceManagedCredits} />
              <Label>Low-credit warning (cents)</Label>
              <Field keyboardType="numeric" onChangeText={setWorkspaceLowCreditWarning} value={workspaceLowCreditWarning} />
              <InlineRow>
                <ActionButton
                  onPress={() => setWorkspaceBillingStatus("beta")}
                  size="compact"
                  tone={workspaceBillingStatus === "beta" ? "primary" : "secondary"}
                >
                  Billing beta
                </ActionButton>
                <ActionButton
                  onPress={() => setWorkspaceBillingStatus("active")}
                  size="compact"
                  tone={workspaceBillingStatus === "active" ? "primary" : "secondary"}
                >
                  Billing active
                </ActionButton>
                <ActionButton
                  onPress={() => setWorkspaceBillingStatus("past_due")}
                  size="compact"
                  tone={workspaceBillingStatus === "past_due" ? "danger" : "secondary"}
                >
                  Past due
                </ActionButton>
                <ActionButton
                  onPress={() => setWorkspaceBillingStatus("restricted")}
                  size="compact"
                  tone={workspaceBillingStatus === "restricted" ? "danger" : "secondary"}
                >
                  Billing restricted
                </ActionButton>
              </InlineRow>
              <Muted>Billing state affects managed-provider access. Workspace status controls whether the workspace is active or suspended.</Muted>
              {workspaceControlsPreview.preview ? (
                <NoticeCard
                  tone={
                    workspaceControlsPreview.preview.warnings.length > 0
                      ? "warning"
                      : workspaceStatus === "suspended" || workspaceBillingStatus === "restricted"
                        ? "danger"
                        : "primary"
                  }
                  title={workspaceControlsPreview.preview.summary}
                >
                  {workspaceControlsPreview.preview.guidance}
                </NoticeCard>
              ) : workspaceControlsPreview.validationError ? (
                <Muted>{workspaceControlsPreview.validationError}</Muted>
              ) : null}
              {workspaceControlsPreview.preview?.warnings.map((warning) => (
                <Muted key={warning}>{warning}</Muted>
              ))}
              <InlineRow>
                <ActionButton
                  onPress={() => setWorkspaceStatus("active")}
                  size="compact"
                  tone={workspaceStatus === "active" ? "primary" : "secondary"}
                >
                  Set active
                </ActionButton>
                <ActionButton
                  onPress={() => setWorkspaceStatus("suspended")}
                  size="compact"
                  tone={workspaceStatus === "suspended" ? "danger" : "secondary"}
                >
                  Set suspended
                </ActionButton>
              </InlineRow>
              {adminMessage ? <Muted>{adminMessage}</Muted> : null}
              <Heading level={3}>Recent billing changes</Heading>
              {adminWorkspaceQuery.data.recentBillingEvents.slice(0, 6).map((event) => (
                <Card compact key={event.id} variant="subtle">
                  <InlineRow>
                    <Pill tone="neutral">{event.eventType.replaceAll("_", " ")}</Pill>
                    <Pill tone="primary">{formatRelativeTime(event.createdAt)}</Pill>
                  </InlineRow>
                  <Muted>
                    {event.deltaCents !== null
                      ? `${formatMoney(event.deltaCents)} change · ${formatMoney(event.balanceAfterCents)} balance`
                      : `${event.fromValue ?? "previous"} -> ${event.toValue ?? "current"}`}
                  </Muted>
                </Card>
              ))}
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
          <InlineRow>
            <Pill tone="neutral">{getAuthMethodLabel(authMethod)}</Pill>
          </InlineRow>
          <Muted>{getAuthPostureSummary(authMethod)}</Muted>
          <InlineRow>
            {legalLinks.map((link) => (
              <Pressable key={link.label} onPress={() => void Linking.openURL(link.url)}>
                <Text
                  style={{
                    color: tokens.primaryButton,
                    fontFamily: tokens.fontMonoStrong,
                    fontSize: 13,
                    fontWeight: "600",
                  }}
                >
                  {link.label}
                </Text>
              </Pressable>
            ))}
          </InlineRow>
          {Object.keys(providerDisclosureStatus).length > 0 ? (
            <Card compact variant="subtle">
              <Heading level={3}>AI provider disclosure</Heading>
              <Muted>Flaude blocks the first live provider send until you accept the provider-sharing notice.</Muted>
              <InlineRow>
                {providerCatalog
                  .filter((provider) => provider.providerId in providerDisclosureStatus)
                  .filter(
                    (provider, index, list) =>
                      list.findIndex((candidate) => candidate.providerId === provider.providerId) === index,
                  )
                  .map((provider) => (
                    <Pill
                      key={provider.providerId}
                      tone={providerDisclosureStatus[provider.providerId] ? "success" : "warning"}
                    >
                      {providerDisclosureStatus[provider.providerId]
                        ? `${provider.label} accepted`
                        : `${provider.label} needs review`}
                    </Pill>
                  ))}
              </InlineRow>
            </Card>
          ) : null}
          <Muted>Sign out clears the local session and revokes this device registration.</Muted>
          <Muted>Delete account permanently removes this account from Flaude.</Muted>
          <ActionButton onPress={() => setShowDeleteAccountConfirm(true)} tone="danger">
            Delete account
          </ActionButton>
          <ActionButton onPress={() => void signOut()} tone="secondary">
            Sign out
          </ActionButton>
        </Card>
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton
              onPress={() => {
                setDeleteAccountConfirmation("");
                setDeleteAccountMessage(null);
                setShowDeleteAccountConfirm(false);
              }}
              size="compact"
              tone="secondary"
            >
              Cancel
            </ActionButton>
            <ActionButton
              disabled={deleteAccountConfirmation !== "DELETE" || deletingAccount}
              onPress={() => void deleteAccount()}
              size="compact"
              tone="danger"
            >
              {deletingAccount ? "Deleting..." : "Delete account"}
            </ActionButton>
          </InlineRow>
        }
        detail="Type DELETE to permanently remove this account. This action signs the device out and clears the stored account from Flaude."
        onClose={() => {
          setDeleteAccountConfirmation("");
          setDeleteAccountMessage(null);
          setShowDeleteAccountConfirm(false);
        }}
        title="Delete account"
        visible={showDeleteAccountConfirm}
      >
        {deleteAccountMessage ? (
          <NoticeCard title="Account deletion failed" tone="danger">
            {deleteAccountMessage}
          </NoticeCard>
        ) : null}
        <Field
          autoCapitalize="characters"
          autoCorrect={false}
          onChangeText={setDeleteAccountConfirmation}
          placeholder="Type DELETE to confirm"
          value={deleteAccountConfirmation}
        />
        <Muted>
          Privacy Policy, Terms, and Account Deletion are published from the invited-beta API host. Keep those
          routes live, truthful, and linked from the auth surface for store review and support handling.
        </Muted>
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Provider setup, model readiness, and saved keys stay together so live access is easier to read."
        onClose={() => setActivePanel(null)}
        title="Providers & models"
        visible={activePanel === "providers"}
      >
        <Card>
          <Heading level={3}>Provider catalog</Heading>
          {providerCatalogQuery.error instanceof Error ? (
            <Muted>{providerCatalogQuery.error.message}</Muted>
          ) : providerCatalogQuery.isLoading ? (
            <Muted>Loading provider posture...</Muted>
          ) : (
            <>
              <InlineRow>
                <Pill tone={runtimeMode === "live" ? "success" : "warning"}>{getRuntimeModeLabel(runtimeMode)}</Pill>
                <Pill tone={providerRolloutSummary.callableNow > 0 ? "success" : "neutral"}>
                  {providerRolloutSummary.callableNow} callable now
                </Pill>
                <Pill tone={providerRolloutSummary.stagedOff > 0 ? "primary" : "neutral"}>
                  {providerRolloutSummary.stagedOff} staged off
                </Pill>
              </InlineRow>
              {providerCatalog.map((provider) => (
                <Card compact key={provider.modelId} variant="subtle">
                  <InlineRow>
                    <Pill tone="primary">{provider.providerId}</Pill>
                    <Pill tone={getProviderStatusTone(provider.status)}>
                      {getProviderAvailabilityLabel(provider.readiness)}
                    </Pill>
                    <Pill tone={getProviderAvailabilityTone(provider.readiness)}>
                      {getProviderRequestPathLabel(provider.readiness.requestPath)}
                    </Pill>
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
                  <Muted>
                    {getProviderCredentialPostureLabel(provider)} ·{" "}
                    {getProviderBillingPostureLabel(provider.readiness)}
                  </Muted>
                  <Muted>
                    {getProviderRolloutLabel(provider.readiness)} ·{" "}
                    {getProviderCredentialSourceLabel(provider.credentialSource)}
                  </Muted>
                </Card>
              ))}
            </>
          )}
        </Card>

        <Card>
          <Heading level={3}>Live access</Heading>
          {runtimePostureQuery.error instanceof Error ? (
            <Muted>{runtimePostureQuery.error.message}</Muted>
          ) : runtimePostureQuery.isLoading ? (
            <Muted>Loading rollout posture...</Muted>
          ) : runtimePosture ? (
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
                  label="Live providers"
                  tone={getActivationStatusTone(runtimePosture.activation)}
                  value={`${runtimePosture.activation.liveCallableProviderCount} callable`}
                />
                <MetricCard
                  label="Risk review"
                  tone={
                    runtimePosture.activation.riskSummary.highOrHigherCount > 0 ||
                    runtimePosture.activation.riskSummary.blockingActions > 0
                      ? "warning"
                      : "success"
                  }
                  value={`${runtimePosture.activation.riskSummary.highOrHigherCount} high+`}
                />
                <MetricCard
                  label="Provider path"
                  tone={getLiveProviderTrafficTone(runtimePosture.liveProviderTraffic)}
                  value={runtimePosture.liveProviderTraffic.service}
                />
                <MetricCard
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
          ) : (
            <Muted>Rollout posture is unavailable for this workspace.</Muted>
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
              <ActionButton
                disabled={providerActionKeyId !== null}
                onPress={() => void revokeProviderKey(key.id)}
                tone="danger"
                size="compact"
              >
                {providerActionKeyId === key.id ? "Revoking..." : "Revoke key"}
              </ActionButton>
            </Card>
          ))}
          {!providerKeys.length ? <Muted>No provider keys saved for this workspace.</Muted> : null}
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
        detail="Current-device registration and push delivery history stay together so notification truth does not split across different menus."
        onClose={() => setActivePanel(null)}
        title="Device & notifications"
        visible={activePanel === "device"}
      >
        <Card>
          <Heading level={3}>This device</Heading>
          <InlineRow>
            <Pill tone={toneForRegistrationStatus(effectiveNotificationRegistration.status)}>
              {effectiveNotificationRegistration.status}
            </Pill>
            <Pill tone="neutral">{effectiveNotificationRegistration.tokenHint ?? "no token hint"}</Pill>
          </InlineRow>
          <Muted>{effectiveNotificationRegistration.message ?? "Check this device registration and recent push truth."}</Muted>
          {effectiveNotificationRegistration.updatedAt ? (
            <Muted>Updated {formatRelativeTime(effectiveNotificationRegistration.updatedAt)}</Muted>
          ) : null}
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
                    <Pill tone={toneForDeliveryStatus(delivery.delivery.status)}>
                      {labelForDeliveryStatus(delivery.delivery.status)}
                    </Pill>
                    <Pill tone="neutral">{delivery.delivery.attemptCount} attempts</Pill>
                  </InlineRow>
                  <Heading level={3}>{delivery.notification.title}</Heading>
                  <Muted>{describeDeliveryStatus(delivery.delivery.status)}</Muted>
                  {delivery.attempts.slice(0, 2).map((attempt) => (
                    <Muted key={attempt.id}>
                      {labelForAttemptOutcome(attempt.outcome)} · {attempt.provider} ·{" "}
                      {formatRelativeTime(attempt.startedAt)}
                    </Muted>
                  ))}
                </Card>
              ))}
              {!workspaceDeliveries.length ? <Muted>No delivery history yet.</Muted> : null}
            </>
          )}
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
        detail="Execution posture, runtime boundaries, and risk events stay together so the important system truth is easy to read."
        onClose={() => setActivePanel(null)}
        title="Security & execution"
        visible={activePanel === "security"}
      >
        <Card>
          <Heading level={3}>Runtime posture</Heading>
          <InlineRow>
            <Pill tone={getExecutionPostureTone(runtimePosture?.execution)}>{getExecutionPostureLabel(runtimePosture?.execution)}</Pill>
            <Pill tone={runtimePosture?.worker === "external" ? "success" : "warning"}>{getWorkerModeLabel(runtimePosture?.worker)}</Pill>
            <Pill tone={runtimePosture?.artifactStore === "gcs" ? "success" : "warning"}>{getArtifactStoreLabel(runtimePosture?.artifactStore)}</Pill>
          </InlineRow>
          <MetricGrid>
            <MetricCard label="Adapter" tone="primary" value={getExecutionAdapterLabel(runtimePosture?.execution.adapterKind)} />
            <MetricCard label="Executor" tone="neutral" value={getExecutionExecutorLabel(runtimePosture?.execution.executorKind)} />
            <MetricCard label="Database" tone={runtimePosture?.database.remote ? "success" : "warning"} value={getDatabaseConnectivityLabel(runtimePosture?.database)} />
          </MetricGrid>
          <Muted>{getDatabaseConnectivityDescription(runtimePosture?.database)}</Muted>
          {runtimePosture ? (
            <Muted>
              Worker network boundary:{" "}
              {getWorkerVpcEgressLabel(
                runtimePosture.rollout.workerUseVpcConnector,
                runtimePosture.rollout.workerVpcEgress,
              )}
            </Muted>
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
                <Pill tone={getRiskEventStatusTone(selectedRiskEvent.status)}>
                  {getRiskEventStatusLabel(selectedRiskEvent.status)}
                </Pill>
                <Pill tone="neutral">{selectedRiskEvent.action}</Pill>
              </InlineRow>
              <Heading level={3}>{selectedRiskEvent.reason}</Heading>
              <Muted>{getRiskEventAcknowledgementLabel(selectedRiskEvent)}</Muted>
              <Label>Optional note</Label>
              <Field onChangeText={setRiskResolutionNote} placeholder="Short resolution note" maxLength={120} value={riskResolutionNote} />
              {riskActionMessage ? <Muted>{riskActionMessage}</Muted> : null}
              <InlineRow>
                <ActionButton
                  disabled={riskActionInFlight || selectedRiskEvent.status === "resolved"}
                  onPress={() => void acknowledgeSelectedRiskEvent()}
                  size="compact"
                  tone="secondary"
                >
                  {riskActionInFlight
                    ? "Saving..."
                    : selectedRiskEvent.status === "acknowledged"
                      ? "Update acknowledgment"
                      : "Acknowledge"}
                </ActionButton>
                <ActionButton
                  disabled={riskActionInFlight}
                  onPress={() => void resolveSelectedRiskEvent()}
                  size="compact"
                  tone={selectedRiskEvent.status === "resolved" ? "secondary" : "primary"}
                >
                  {riskActionInFlight
                    ? "Saving..."
                    : selectedRiskEvent.status === "resolved"
                      ? "Update resolution"
                      : "Resolve"}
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
          {!riskEvents.length ? (
            <Muted>{showRiskHistory ? "No risk events recorded yet." : "No active risk events right now."}</Muted>
          ) : null}
        </Card>
      </BottomCardModal>
    </Screen>
  );
}
