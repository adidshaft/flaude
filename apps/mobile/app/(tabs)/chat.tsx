import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clipboard, Keyboard, KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, Text, View, Pressable } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import {
  ActionButton,
  Card,
  Divider,
  Field,
  Heading,
  InlineRow,
  ListRow,
  Muted,
  NoticeCard,
  Pill,
  ProgressBar,
  TerminalLine,
  TerminalPanel,
  SectionTitle,
  StackableCard,
  BottomCardModal,
  SideBarModal,
  useThemeStyles,
} from "../../src/components/primitives";
import { CompactChatComposer, FocusedComposeModal } from "../../src/components/chat/compose";
import { AssistantMessageContent } from "../../src/components/chat/transcript";
import { ContextChipRow, ContextSelectorModal } from "../../src/components/work-context";
import { api, createNonce } from "../../src/lib/api";
import {
  appendContextSnippet,
  buildAddContextOptions,
  getCompactModelLabel,
  getConversationModeCapabilityHint,
  getConversationModeCostHint,
  getConversationModeLabel,
  getConversationModeRuntimeTruth,
  getConversationModeSummary,
  getModelCostClass,
  getModelMetadataLine,
  type ConversationMode,
} from "../../src/lib/chat-controls";
import { buildTranscriptWindow } from "../../src/lib/chat-transcript";
import {
  buildPrimaryThreadShortlist,
  buildProjectThreadGroups,
  filterProjectThreadGroups,
  getLinkedTerminalSessionsForChat,
  getRecentDeploymentsForProject,
  resolveLinkedTerminalJumpTarget,
  toggleCollapsedGroup,
} from "../../src/lib/chat-workspace";
import { formatCompactNumber, formatMoney, formatRelativeTime, getJobStatusTone } from "../../src/lib/dashboard";
import { draftStore } from "../../src/lib/drafts";
import {
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getExecutionRuntimeDescription,
  getRealtimeStatusDescription,
  getRealtimeStatusLabel,
  getRealtimeStatusTone,
} from "../../src/lib/execution-posture";
import {
  buildJobSummary,
  getJobAttemptSummary,
  getJobLivenessSummary,
  getJobNextAction,
  getJobRemoteSummary,
  getJobStatusLabel,
  isJobCancelRequested,
  isTerminalJobStatus,
  summarizeJobEvent,
} from "../../src/lib/jobs";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderAvailabilityTone,
  getProviderBillingPostureLabel,
  getProviderCredentialPostureLabel,
  getProviderCredentialSourceLabel,
  getProviderDisplayName,
  getProviderPickerLabel,
  getProviderRequestPathLabel,
  getProviderStatusTone,
  getRuntimeModeLabel,
} from "../../src/lib/provider-readiness";
import { getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import { getActiveJobRefetchInterval, getJobsListRefetchInterval, shouldFetchDetailedChatUsage } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useScreenActive } from "../../src/lib/use-screen-active";
import {
  buildRestorableSurfaceHref,
  getProjectIdForChatSession,
  resolveSelectedChatSessionId,
  resolveSelectedProjectId,
} from "../../src/lib/work-context";
import { getEmptySurfacePrompt, getWorkspaceAccessBanner } from "../../src/lib/access-states";
import { trackActivationCheckpoint } from "../../src/lib/activation-events";
import {
  aiDisclosureStore,
  getAiDisclosureDetail,
  getAiDisclosurePills,
  getAiDisclosureTitle,
  isAiDisclosureRequired,
  type AiDisclosureTarget,
} from "../../src/lib/ai-disclosure";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";

const defaultChatDraft = "Design a safe mobile-first coding flow for this workspace.";
const draftPersistDelayMs = 350;

type ChatPanel = "conversation" | "terminal";
type PendingChatSubmit = {
  fingerprint: string;
  messageKey: string;
  sessionKey: string;
};

const activeChatJobStatuses = new Set(["awaiting_input", "canceling", "queued", "running"]);

function getWatchedRunProgress(status: string | null) {
  switch (status) {
    case "queued":
      return 0.18;
    case "running":
      return 0.62;
    case "canceling":
      return 0.76;
    case "awaiting_input":
      return 0.82;
    case "succeeded":
    case "failed":
    case "canceled":
    case "timed_out":
    case "blocked_by_policy":
      return 1;
    default:
      return 0;
  }
}

export default function ChatScreen() {
  const queryClient = useQueryClient();
  const { tokens } = useThemeStyles();
  const params = useLocalSearchParams<{ chatSessionId?: string; jobId?: string; projectId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("chat");
  const workContext = useWorkContextStore((state) =>
    getWorkspaceSelection(state.selectionsByWorkspace, workspaceId),
  );
  const setActiveJobId = useWorkContextStore((state) => state.setActiveJobId);
  const setChatSessionId = useWorkContextStore((state) => state.setChatSessionId);
  const setCollapsedChatProjectIds = useWorkContextStore((state) => state.setCollapsedChatProjectIds);
  const setProjectId = useWorkContextStore((state) => state.setProjectId);
  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 45_000,
  });
  const providersQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 45_000,
  });
  const shouldFetchUsageDetail = shouldFetchDetailedChatUsage({
    jobs: overviewQuery.data?.jobs,
    runtimeMode: providersQuery.data?.runtimeMode ?? null,
    screenActive,
    workspaceId,
  });
  const usageQuery = useQuery({
    enabled: shouldFetchUsageDetail,
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
    refetchInterval: (query) => {
      if (!shouldFetchUsageDetail) {
        return false;
      }
      const data = query.state.data as
        | {
            reconciliation?: {
              pendingEstimatedCostCents?: number;
              pendingEstimatedTokens?: number;
            };
          }
        | undefined;
      const pendingCost = data?.reconciliation?.pendingEstimatedCostCents ?? 0;
      const pendingTokens = data?.reconciliation?.pendingEstimatedTokens ?? 0;
      return pendingCost > 0 || pendingTokens > 0 ? 12_000 : false;
    },
  });
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 25 }),
    queryKey: ["jobs", workspaceId],
    refetchInterval: (query) => {
      const data = query.state.data as { jobs?: { status: string }[] } | undefined;
      return getJobsListRefetchInterval(screenActive, data?.jobs);
    },
  });
  const healthQuery = useQuery({
    enabled: screenActive,
    queryFn: () => api.fetchHealth(),
    queryKey: ["health"],
    retry: false,
    staleTime: 30_000,
  });

  const [draft, setDraft] = useState(defaultChatDraft);
  const [selectedProviderModel, setSelectedProviderModel] = useState<string | null>(null);
  const [selectedConversationMode, setSelectedConversationMode] = useState<ConversationMode>("planning");
  const [activePanel, setActivePanel] = useState<ChatPanel>("conversation");
  const [draftRestored, setDraftRestored] = useState(false);
  const [sending, setSending] = useState(false);
  const [showAddContextMenu, setShowAddContextMenu] = useState(false);
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [showConversationModeSelector, setShowConversationModeSelector] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showLinkedTerminalSelector, setShowLinkedTerminalSelector] = useState(false);
  const [showModelSelector, setShowModelSelector] = useState(false);
  const [showThreadSelector, setShowThreadSelector] = useState(false);
  const [showAllTerminalLines, setShowAllTerminalLines] = useState(false);
  const [contextCollapsed, setContextCollapsed] = useState(true);
  const [showAiDisclosure, setShowAiDisclosure] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectType, setNewProjectType] = useState<"website" | "cloud-service" | "mobile-app">("website");
  const [creatingProject, setCreatingProject] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [threadQuery, setThreadQuery] = useState("");
  const [updatingThreadPreferences, setUpdatingThreadPreferences] = useState(false);
  const [controlMessage, setControlMessage] = useState<string | null>(null);
  const [createProjectMessage, setCreateProjectMessage] = useState<string | null>(null);
  const pendingAiDisclosureRef = useRef<AiDisclosureTarget | null>(null);
  const pendingSubmitRef = useRef<PendingChatSubmit | null>(null);
  const addContextModalDetail =
    "Add context uses real mobile-safe inputs only. Unsupported inputs stay gated instead of pretending to attach hidden data.";
  const chatSessionId = workContext.chatSessionId;
  const collapsedChatProjectIds = workContext.collapsedChatProjectIds;
  const selectedProjectId = workContext.projectId;
  const selectedJobId = workContext.activeJobId;
  const jobRealtime = useRealtimeSubscription("job", selectedJobId, {
    enabled: screenActive && Boolean(selectedJobId),
  });
  const activeJobQuery = useQuery({
    enabled: screenActive && Boolean(selectedJobId),
    queryFn: () => api.fetchJob(selectedJobId!),
    queryKey: ["job", selectedJobId],
    refetchInterval: (query) => {
      const status = (query.state.data as { job?: { status?: string } } | undefined)?.job?.status ?? null;
      return getActiveJobRefetchInterval({
        realtimeConnected: jobRealtime.status === "connected",
        screenActive,
        status,
      });
    },
  });
  const jobEventsQuery = useQuery({
    enabled: screenActive && Boolean(selectedJobId),
    queryFn: () => api.fetchJobEvents(selectedJobId!),
    queryKey: ["job-events", selectedJobId],
    refetchInterval: (query) => {
      const status = (query.state.data as { job?: { status?: string } } | undefined)?.job?.status ?? null;
      return getActiveJobRefetchInterval({
        realtimeConnected: jobRealtime.status === "connected",
        screenActive,
        status,
      });
    },
  });

  useEffect(() => {
    if (typeof params.chatSessionId === "string" && params.chatSessionId) {
      if (workspaceId) {
        setChatSessionId(workspaceId, params.chatSessionId);
      }
    }
  }, [params.chatSessionId, setChatSessionId, workspaceId]);

  useEffect(() => {
    if (typeof params.projectId === "string" && params.projectId && workspaceId) {
      setProjectId(workspaceId, params.projectId);
    }
  }, [params.projectId, setProjectId, workspaceId]);

  useEffect(() => {
    if (typeof params.jobId === "string" && params.jobId && workspaceId) {
      setActiveJobId(workspaceId, params.jobId);
      setActivePanel("terminal");
    }
  }, [params.jobId, setActiveJobId, workspaceId]);

  useEffect(() => {
    let cancelled = false;

    if (!workspaceId) {
      setDraft(defaultChatDraft);
      setDraftRestored(true);
      return () => {
        cancelled = true;
      };
    }

    setDraftRestored(false);
    void draftStore
      .readChatDraft(workspaceId, {
        chatSessionId,
        projectId: selectedProjectId,
      })
      .then((storedDraft) => {
      if (cancelled) {
        return;
      }
      setDraft(storedDraft?.text?.trim() ? storedDraft.text : defaultChatDraft);
      if (storedDraft?.selectedProviderModel) {
        setSelectedProviderModel(storedDraft.selectedProviderModel);
      }
      setSelectedConversationMode(storedDraft?.selectedConversationMode ?? "planning");
      setDraftRestored(true);
      });

    return () => {
      cancelled = true;
    };
  }, [chatSessionId, selectedProjectId, workspaceId]);

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const nextProjectId = resolveSelectedProjectId(overviewQuery.data?.projects, selectedProjectId);
    if (nextProjectId !== selectedProjectId) {
      setProjectId(workspaceId, nextProjectId);
    }
  }, [overviewQuery.data?.projects, selectedProjectId, setProjectId, workspaceId]);

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const nextChatSessionId = resolveSelectedChatSessionId(
      overviewQuery.data?.chatSessions,
      chatSessionId,
      selectedProjectId,
    );
    if (nextChatSessionId !== chatSessionId) {
      setChatSessionId(workspaceId, nextChatSessionId);
    }
  }, [chatSessionId, overviewQuery.data?.chatSessions, selectedProjectId, setChatSessionId, workspaceId]);

  useEffect(() => {
    if (!selectedProviderModel) {
      const firstEnabled = providersQuery.data?.providers.find((provider) => provider.status !== "disabled");
      if (firstEnabled) {
        setSelectedProviderModel(`${firstEnabled.providerId}::${firstEnabled.modelId}`);
      }
    }
  }, [providersQuery.data?.providers, selectedProviderModel]);

  useEffect(() => {
    if (selectedJobId) {
      return;
    }
    const nextJobId = jobsQuery.data?.jobs.find((job) => !isTerminalJobStatus(job.status))?.id ?? jobsQuery.data?.jobs[0]?.id ?? null;
    if (nextJobId && workspaceId) {
      setActiveJobId(workspaceId, nextJobId);
    }
  }, [jobsQuery.data?.jobs, selectedJobId, setActiveJobId, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !draftRestored) {
      return;
    }

    const timeout = setTimeout(() => {
      void draftStore.saveChatDraft(workspaceId, {
        selectedConversationMode,
        selectedProviderModel,
        text: draft,
      }, {
        chatSessionId,
        projectId: selectedProjectId,
      });
    }, draftPersistDelayMs);

    return () => {
      clearTimeout(timeout);
    };
  }, [chatSessionId, draft, draftRestored, selectedConversationMode, selectedProjectId, selectedProviderModel, workspaceId]);

  const availableModels = providersQuery.data?.providers ?? [];
  const selectedModel = useMemo(() => {
    const [providerId, modelId] = (selectedProviderModel ?? "mock::mock/ship-fast").split("::");
    return { modelId, providerId };
  }, [selectedProviderModel]);
  const selectedCatalogEntry =
    availableModels.find(
      (provider) => provider.providerId === selectedModel.providerId && provider.modelId === selectedModel.modelId,
    ) ?? null;
  const sortedModels = useMemo(() => {
    const entries = [...availableModels];
    return entries.sort((left, right) => {
      if (`${left.providerId}::${left.modelId}` === selectedProviderModel) {
        return -1;
      }
      if (`${right.providerId}::${right.modelId}` === selectedProviderModel) {
        return 1;
      }
      if (left.readiness.available !== right.readiness.available) {
        return left.readiness.available ? -1 : 1;
      }
      return left.label.localeCompare(right.label);
    });
  }, [availableModels, selectedProviderModel]);
  const canSubmit =
    Boolean(draft.trim()) &&
    draftRestored &&
    !sending &&
    !updatingThreadPreferences &&
    !providersQuery.isLoading &&
    !providersQuery.isError &&
    Boolean(selectedCatalogEntry?.readiness.available);
  const pendingSpendCents = usageQuery.data?.reconciliation.pendingEstimatedCostCents ?? 0;
  const selectedProviderSummary = selectedCatalogEntry
    ? `${getProviderCredentialSourceLabel(selectedCatalogEntry.credentialSource)} · ${getProviderRequestPathLabel(selectedCatalogEntry.readiness.requestPath)}`
    : "Choose a provider before you send the first turn.";
  const selectedModelMetadata = getModelMetadataLine(selectedCatalogEntry);
  const selectedModeMetadata = [
    getConversationModeCapabilityHint(selectedConversationMode),
    getConversationModeCostHint(selectedConversationMode),
  ].join(" · ");
  const selectedChatSession =
    overviewQuery.data?.chatSessions.find((chatSession) => chatSession.id === chatSessionId) ?? null;
  useEffect(() => {
    if (!selectedChatSession) {
      return;
    }

    setSelectedProviderModel(`${selectedChatSession.providerId}::${selectedChatSession.modelId}`);
    setSelectedConversationMode(selectedChatSession.conversationMode);
    setControlMessage(null);
  }, [
    selectedChatSession?.conversationMode,
    selectedChatSession?.id,
    selectedChatSession?.modelId,
    selectedChatSession?.providerId,
  ]);
  const selectedProject =
    overviewQuery.data?.projects.find(
      (project) =>
        project.id ===
        (getProjectIdForChatSession(overviewQuery.data?.chatSessions, chatSessionId) ?? selectedProjectId),
    ) ??
    overviewQuery.data?.projects[0] ??
    null;
  const aiDisclosureTarget = useMemo<AiDisclosureTarget | null>(() => {
    if (!workspaceId || !selectedCatalogEntry) {
      return null;
    }

    return {
      credentialSource: selectedCatalogEntry.credentialSource,
      modelId: selectedCatalogEntry.modelId,
      modelLabel: selectedCatalogEntry.label,
      providerId: selectedCatalogEntry.providerId,
      providerLabel: getProviderDisplayName(selectedCatalogEntry.providerId),
      requestPath: selectedCatalogEntry.readiness.requestPath,
      threadLabel: selectedChatSession?.title ?? selectedProject?.name ?? "this new thread",
      workspaceId,
    };
  }, [selectedCatalogEntry, selectedChatSession?.title, selectedProject?.name, workspaceId]);
  const selectedProjectSummary = selectedProject ? getProjectSurfaceSummary(selectedProject) : null;
  const accessBanner = getWorkspaceAccessBanner({
    planId: overviewQuery.data?.workspace.planId ?? null,
    status: overviewQuery.data?.workspace.status ?? null,
  });
  const activeAiDisclosureTarget = pendingAiDisclosureRef.current ?? aiDisclosureTarget;
  const workspaceLabel = overviewQuery.data?.workspace.name ?? "Current workspace";
  const projectThreadGroups = useMemo(
    () => buildProjectThreadGroups(overviewQuery.data?.projects, overviewQuery.data?.chatSessions),
    [overviewQuery.data?.chatSessions, overviewQuery.data?.projects],
  );
  const filteredProjectThreadGroups = useMemo(
    () => filterProjectThreadGroups(projectThreadGroups, threadQuery),
    [projectThreadGroups, threadQuery],
  );
  const primaryThreads = useMemo(
    () => buildPrimaryThreadShortlist(projectThreadGroups, selectedChatSession?.id, 4),
    [projectThreadGroups, selectedChatSession?.id],
  );
  useEffect(() => {
    if (!workspaceId || !selectedChatSession?.projectId) {
      return;
    }

    if (selectedChatSession.projectId !== selectedProjectId) {
      setProjectId(workspaceId, selectedChatSession.projectId);
    }
  }, [selectedChatSession?.projectId, selectedProjectId, setProjectId, workspaceId]);
  const watchedJob =
    activeJobQuery.data?.job ??
    jobsQuery.data?.jobs.find((job) => job.id === selectedJobId) ??
    jobsQuery.data?.jobs[0] ??
    null;
  const watchedProject = watchedJob?.projectId
    ? overviewQuery.data?.projects.find((project) => project.id === watchedJob.projectId) ?? null
    : null;
  const watchedProjectSummary = watchedProject ? getProjectSurfaceSummary(watchedProject) : null;
  const liveJobs = (jobsQuery.data?.jobs ?? []).filter((job) => !isTerminalJobStatus(job.status));
  const recentJobs = jobsQuery.data?.jobs ?? [];
  const linkedTerminalSessions = useMemo(
    () =>
      getLinkedTerminalSessionsForChat(
        selectedChatSession?.id,
        jobsQuery.data?.jobs,
        overviewQuery.data?.terminalSessions,
      ),
    [jobsQuery.data?.jobs, overviewQuery.data?.terminalSessions, selectedChatSession?.id],
  );
  const linkedTerminalResolution = useMemo(
    () => resolveLinkedTerminalJumpTarget(linkedTerminalSessions),
    [linkedTerminalSessions],
  );
  const recentDeployments = useMemo(
    () => getRecentDeploymentsForProject(selectedProject?.id, jobsQuery.data?.jobs),
    [jobsQuery.data?.jobs, selectedProject?.id],
  );
  const addContextOptions = useMemo(
    () =>
      buildAddContextOptions({
        jobs: jobsQuery.data?.jobs,
        linkedTerminalSessions,
        selectedChatSession,
        selectedProject,
      }),
    [jobsQuery.data?.jobs, linkedTerminalSessions, selectedChatSession, selectedProject],
  );
  const watchedJobStatusLabel = watchedJob ? getJobStatusLabel(watchedJob.status, watchedJob) : "idle";
  const watchedJobStatusTone = watchedJob
    ? isJobCancelRequested(watchedJob)
      ? "warning"
      : getJobStatusTone(watchedJob.status)
    : "neutral";
  const watchedJobSummary = watchedJob
    ? `${watchedJob.command?.trim() ? watchedJob.command : watchedJob.type.replaceAll("_", " ")} · ${formatRelativeTime(watchedJob.createdAt)}`
    : "Ask Flaude to inspect files, run tests, or build something. The latest run will surface here.";
  const watchedJobMeta = watchedJob
    ? [getJobAttemptSummary(watchedJob), getJobLivenessSummary(watchedJob), getJobRemoteSummary(watchedJob)]
        .filter((value): value is string => Boolean(value))
        .join(" · ")
    : "";
  const mergedTerminalEvents = useMemo(() => {
    const events = [...(jobEventsQuery.data?.events ?? []), ...jobRealtime.events];
    const unique = new Map<string, (typeof events)[number]>();

    for (const event of events) {
      unique.set(`${event.entityType}:${event.entityId}:${event.seq}`, event);
    }

    return [...unique.values()].sort((left, right) => left.seq - right.seq).slice(-60);
  }, [jobEventsQuery.data?.events, jobRealtime.events]);
  const visibleTerminalEvents = showAllTerminalLines ? mergedTerminalEvents : mergedTerminalEvents.slice(-8);
  const terminalNextAction = watchedJob ? getJobNextAction(watchedJob) : "Use the composer below. The terminal stays read-only on mobile.";
  const health = healthQuery.data ?? null;
  const providerSelectorOptions = useMemo(
    () =>
      sortedModels.map((provider) => ({
        detail: [
          getModelMetadataLine(provider),
          getProviderCredentialSourceLabel(provider.credentialSource),
          getProviderActionLabel(provider.readiness),
        ].join(" · "),
        disabled: !provider.readiness.available,
        id: `${provider.providerId}::${provider.modelId}`,
        label:
          selectedProviderModel === `${provider.providerId}::${provider.modelId}`
            ? "current"
            : provider.status,
        labelTone:
          selectedProviderModel === `${provider.providerId}::${provider.modelId}`
            ? "primary"
            : getProviderStatusTone(provider.status),
        meta: getProviderPickerLabel(provider),
        title: provider.label,
      })),
    [selectedProviderModel, sortedModels],
  );

  function getSubmitFingerprint() {
    return JSON.stringify({
      conversationMode: selectedConversationMode,
      draft: draft.trim(),
      projectId: selectedProject?.id ?? overviewQuery.data?.projects[0]?.id ?? null,
      providerModel: selectedProviderModel,
      workspaceId,
    });
  }

  function getPendingSubmit() {
    const fingerprint = getSubmitFingerprint();
    if (pendingSubmitRef.current?.fingerprint === fingerprint) {
      return pendingSubmitRef.current;
    }

    const nextPendingSubmit = {
      fingerprint,
      messageKey: createNonce("chat_message"),
      sessionKey: createNonce("chat_session"),
    };
    pendingSubmitRef.current = nextPendingSubmit;
    return nextPendingSubmit;
  }

  async function ensureChatSession(idempotencyKey?: string) {
    if (chatSessionId || !workspaceId || !selectedCatalogEntry) {
      return chatSessionId;
    }
    const created = await api.createChatSession(workspaceId, {
      conversationMode: selectedConversationMode,
      idempotencyKey,
      modelId: selectedCatalogEntry.modelId,
      projectId: selectedProject?.id ?? overviewQuery.data?.projects[0]?.id ?? null,
      providerId: selectedCatalogEntry.providerId,
      title: "Mobile workspace chat",
    });
    setChatSessionId(workspaceId, created.chatSession.id);
    return created.chatSession.id;
  }

  async function updateThreadPreferences(next: {
    conversationMode?: ConversationMode;
    selectedProviderModel?: string;
  }) {
    const previousProviderModel = selectedProviderModel;
    const previousConversationMode = selectedConversationMode;
    const nextProviderModel = next.selectedProviderModel ?? selectedProviderModel;
    const nextMode = next.conversationMode ?? selectedConversationMode;

    setSelectedConversationMode(nextMode);
    if (nextProviderModel) {
      setSelectedProviderModel(nextProviderModel);
    }
    setControlMessage(null);

    if (!chatSessionId) {
      return;
    }

    const [providerId, modelId] = (nextProviderModel ?? "").split("::");
    setUpdatingThreadPreferences(true);
    try {
      await api.updateChatSession(chatSessionId, {
        conversationMode: nextMode,
        modelId: modelId || undefined,
        providerId: providerId || undefined,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chatSession", chatSessionId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
      ]);
    } catch (error) {
      setSelectedConversationMode(previousConversationMode);
      setSelectedProviderModel(previousProviderModel);
      setControlMessage(error instanceof Error ? error.message : "Chat controls could not be updated.");
    } finally {
      setUpdatingThreadPreferences(false);
    }
  }

  function addContextToDraft(optionId: "media" | "mentions" | "workflows") {
    const nextDraft = appendContextSnippet(draft, optionId, {
      jobs: jobsQuery.data?.jobs,
      linkedTerminalSessions,
      selectedChatSession,
      selectedProject,
    });
    setDraft(nextDraft);
  }

  async function submit() {
    if (!canSubmit) {
      return;
    }

    if (aiDisclosureTarget && isAiDisclosureRequired(aiDisclosureTarget)) {
      let disclosureAccepted = false;
      try {
        disclosureAccepted = await aiDisclosureStore.hasAcknowledged(
          aiDisclosureTarget.workspaceId,
          aiDisclosureTarget.providerId,
        );
      } catch (error) {
        setControlMessage(error instanceof Error ? error.message : "Provider disclosure status could not be confirmed.");
        return;
      }

      if (!disclosureAccepted) {
        pendingAiDisclosureRef.current = aiDisclosureTarget;
        setShowAiDisclosure(true);
        return;
      }
    }

    setSending(true);
    Keyboard.dismiss();
    try {
      const pendingSubmit = getPendingSubmit();
      const ensuredChatSessionId = await ensureChatSession(pendingSubmit.sessionKey);
      if (!ensuredChatSessionId) {
        return;
      }

      await api.sendChatMessage(ensuredChatSessionId, draft, pendingSubmit.messageKey);
      setDraft("");
      pendingSubmitRef.current = null;
      if (workspaceId) {
        await draftStore.saveChatDraft(workspaceId, {
          selectedConversationMode,
          selectedProviderModel,
          text: "",
        }, {
          chatSessionId: ensuredChatSessionId,
          projectId: selectedProject?.id ?? null,
        });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chatSession", ensuredChatSessionId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
      ]);
      await trackActivationCheckpoint({
        checkpoint: "chat.first_started",
        detail: "Sent the first successful chat turn from mobile.",
        surface: "Chat",
        workspaceId,
      });
      setShowComposeModal(false);
    } finally {
      setSending(false);
    }
  }

  async function acceptAiDisclosure() {
    const disclosure = pendingAiDisclosureRef.current;
    if (!disclosure) {
      setShowAiDisclosure(false);
      return;
    }

    try {
      await aiDisclosureStore.acknowledge(disclosure);
      pendingAiDisclosureRef.current = null;
      setShowAiDisclosure(false);
      await submit();
    } catch (error) {
      setControlMessage(error instanceof Error ? error.message : "Could not save provider disclosure.");
    }
  }

  function toggleProjectGroup(groupId: string) {
    if (!workspaceId) {
      return;
    }
    setCollapsedChatProjectIds(workspaceId, toggleCollapsedGroup(collapsedChatProjectIds, groupId));
  }

  function openLinkedTerminal() {
    if (linkedTerminalResolution.kind === "none") {
      router.push(
        buildRestorableSurfaceHref("terminal", {}, { projectId: selectedProject?.id ?? null }) as Href,
      );
      return;
    }

    if (linkedTerminalResolution.kind === "multiple") {
      setShowLinkedTerminalSelector(true);
      return;
    }

    router.push(
      buildRestorableSurfaceHref(
        "terminal",
        { terminalSessionId: linkedTerminalResolution.session.id },
        { projectId: selectedProject?.id ?? null },
      ) as Href,
    );
  }

  async function createProject() {
    if (!workspaceId || creatingProject || !newProjectName.trim()) {
      return;
    }

    setCreatingProject(true);
    setCreateProjectMessage(null);

    try {
      const response = await api.createProject(workspaceId, {
        name: newProjectName.trim(),
        type: newProjectType,
      });
      await queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] });
      setProjectId(workspaceId, response.project.id);
      setChatSessionId(workspaceId, null);
      setShowCreateProject(false);
      setNewProjectName("");
      setNewProjectType("website");
      router.push({
        pathname: "/project/[id]",
        params: { id: response.project.id },
      } as Href);
    } catch (error) {
      setCreateProjectMessage(error instanceof Error ? error.message : "Project creation failed.");
    } finally {
      setCreatingProject(false);
    }
  }


  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }} keyboardVerticalOffset={0}>
        {/* Compact 1-line header */}
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable onPress={() => setShowSidebar(true)} hitSlop={8} style={{ padding: 4 }}>
            <Feather name="menu" size={17} color={tokens.text} />
          </Pressable>

          {/* Title + status dot */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, flexShrink: 0,
              backgroundColor: liveJobs.length > 0 ? tokens.pillWarningBorder : tokens.pillSuccessBorder,
            }} />
            <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 13, color: tokens.text, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
              {selectedChatSession?.title ?? selectedProject?.name ?? "Chat"}
            </Text>
          </View>

          {/* Right: timestamp + quick-jump icons (CLI, Project) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 11 }} numberOfLines={1}>
              {selectedChatSession ? formatRelativeTime(selectedChatSession.updatedAt) : "new thread"}
            </Text>
            {linkedTerminalSessions[0] ? (
              <Pressable onPress={openLinkedTerminal} hitSlop={10} style={{ padding: 3 }}>
                <Feather name="terminal" size={16} color={tokens.textMuted} />
              </Pressable>
            ) : null}
            {selectedProject ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/project/[id]",
                    params: { id: selectedProject.id },
                  } as Href)
                }
                hitSlop={10}
                style={{ padding: 3 }}
              >
                <Feather name="folder" size={16} color={tokens.textMuted} />
              </Pressable>
            ) : null}
          </View>
        </View>


        {/* Error banner */}
        {accessBanner ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
            <Pressable onPress={() => router.push("/(tabs)/more")} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 5, paddingHorizontal: 10, backgroundColor: tokens.pillWarningBg, borderRadius: 10, borderWidth: 1, borderColor: tokens.pillWarningBorder }}>
              <Feather name="alert-triangle" size={11} color={tokens.pillWarningText} />
              <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.pillWarningText, flex: 1 }} numberOfLines={1}>{accessBanner.title} · {accessBanner.actionLabel}</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Content area: conversation transcript OR terminal panel — both fill remaining vertical space */}
        <View style={{ flex: 1 }}>
            {activePanel === "conversation" ? (
          <ChatTranscript chatSessionId={chatSessionId} screenActive={screenActive} onEditMessage={setDraft} />
            ) : null}

            {activePanel === "terminal" ? (
              <ScrollView
                contentContainerStyle={{ gap: 12, padding: 14 }}
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={Keyboard.dismiss}
                showsVerticalScrollIndicator={false}
              >
                <Card>
                  <InlineRow>
                    <Pill tone={watchedJobStatusTone}>{watchedJobStatusLabel}</Pill>
                    <Pill tone={getRealtimeStatusTone(jobRealtime.status)}>{getRealtimeStatusLabel(jobRealtime.status)}</Pill>
                    <Pill tone={getExecutionPostureTone(health?.execution)}>{getExecutionPostureLabel(health?.execution)}</Pill>
                  </InlineRow>
                  <Heading>Terminal watch</Heading>
                  <Muted>{watchedJobSummary}</Muted>
                  <Muted>{terminalNextAction}</Muted>
                  {watchedJobMeta ? <Muted>{watchedJobMeta}</Muted> : null}
                  <ProgressBar
                    detail={watchedProject ? `${watchedProject.name} · ${watchedProjectSummary?.statusLabel ?? "selected"}` : getExecutionRuntimeDescription(health)}
                    label="Run posture"
                    tone={watchedJobStatusTone}
                    value={getWatchedRunProgress(watchedJob?.status ?? null)}
                  />
                </Card>

              {jobRealtime.status === "reconnecting" || jobRealtime.status === "offline" ? (
                <NoticeCard title={getRealtimeStatusLabel(jobRealtime.status)} tone={getRealtimeStatusTone(jobRealtime.status)}>
                  {getRealtimeStatusDescription(jobRealtime.status)}
                </NoticeCard>
              ) : null}

              <Card>
                <Heading>Recent runs</Heading>
                <Muted>Pick what to watch. If you want anything to change, ask for it in the composer below.</Muted>
                <Divider />
                {recentJobs.slice(0, 6).map((job) => (
                  <ListRow
                    key={job.id}
                    accessory={
                      <Pill tone={job.id === watchedJob?.id ? "primary" : isJobCancelRequested(job) ? "warning" : getJobStatusTone(job.status)}>
                        {job.id === watchedJob?.id ? "watching" : getJobStatusLabel(job.status, job)}
                      </Pill>
                    }
                    detail={[formatRelativeTime(job.createdAt), getJobAttemptSummary(job), getJobRemoteSummary(job)]
                      .filter((value): value is string => Boolean(value))
                      .join(" · ")}
                    onPress={() => {
                      if (!workspaceId) {
                        return;
                      }
                      setActiveJobId(workspaceId, job.id);
                    }}
                    title={buildJobSummary(job)}
                  />
                ))}
                {!recentJobs.length ? (
                  <NoticeCard title="No terminal activity yet" tone="neutral">
                    Runs, builds, and deploys will surface here after the first piece of work starts.
                  </NoticeCard>
                ) : null}
                {liveJobs.length ? (
                  <Muted>{formatCompactNumber(liveJobs.length)} run{liveJobs.length === 1 ? "" : "s"} still moving in this workspace.</Muted>
                ) : null}
              </Card>

              <Card>
                <Heading>Read-only tail</Heading>
                <Muted>Terminal output stays visible for confidence and debugging. Tap a linked CLI session when the conversation needs direct command work.</Muted>
                <TerminalPanel>
                  {visibleTerminalEvents.map((event) => (
                    <TerminalLine key={`${event.entityType}:${event.entityId}:${event.seq}`}>
                      {formatRelativeTime(event.createdAt).split(" ")[0]} {summarizeJobEvent(event)}
                    </TerminalLine>
                  ))}
                  {!mergedTerminalEvents.length ? <TerminalLine muted>$ Waiting for output...</TerminalLine> : null}
                </TerminalPanel>
                {mergedTerminalEvents.length > 8 ? (
                  <ActionButton size="compact" onPress={() => setShowAllTerminalLines((current) => !current)} tone="secondary">
                    {showAllTerminalLines ? "Show recent lines" : `Show all ${mergedTerminalEvents.length} lines`}
                  </ActionButton>
                ) : null}
                {linkedTerminalSessions.map((terminalSession) => (
                  <ListRow
                    key={terminalSession.id}
                    accessory={<Pill tone={terminalSession.status === "running" ? "warning" : "neutral"}>{terminalSession.status}</Pill>}
                    detail={terminalSession.lastCommandAt ? `last command ${formatRelativeTime(terminalSession.lastCommandAt)}` : "Ready for a command"}
                    onPress={() =>
                      router.push(
                        buildRestorableSurfaceHref(
                          "terminal",
                          { terminalSessionId: terminalSession.id },
                          { projectId: selectedProject?.id ?? null },
                        ) as Href,
                      )
                    }
                    title={`Open ${terminalSession.title}`}
                  />
                ))}
              </Card>
              </ScrollView>
            ) : null}
          </View>

        <CompactChatComposer
          canSubmit={canSubmit}
          controlMessage={controlMessage}
          draft={draft}
          draftRestored={draftRestored}
          modeBiasLabel={selectedConversationMode === "planning" ? "planning bias" : "fast bias"}
          modeLabel={getConversationModeLabel(selectedConversationMode)}
          modelAvailabilityLabel={
            selectedCatalogEntry ? getProviderAvailabilityLabel(selectedCatalogEntry.readiness) : null
          }
          modelAvailabilityTone={
            selectedCatalogEntry ? getProviderAvailabilityTone(selectedCatalogEntry.readiness) : "neutral"
          }
          modelCostLabel={selectedCatalogEntry ? getModelCostClass(selectedCatalogEntry.costTier) : "Pending"}
          modelLabel={getCompactModelLabel(selectedCatalogEntry)}
          modelMetadataLine={
            selectedCatalogEntry ? `${selectedProviderSummary} · ${selectedModelMetadata}` : null
          }
          onChangeDraft={setDraft}
          onOpenAddContext={() => setShowAddContextMenu(true)}
          onOpenCompose={() => setShowComposeModal(true)}
          onOpenConversationMode={() => setShowConversationModeSelector(true)}
          onOpenModel={() => setShowModelSelector(true)}
          onSubmit={() => void submit()}
          projectName={selectedProject?.name}
          runtimeTruth={getConversationModeRuntimeTruth(selectedConversationMode)}
          sending={sending}
          threadStateLabel={selectedChatSession ? "durable thread" : "new thread"}
          updatingThreadPreferences={updatingThreadPreferences}
        />
      </KeyboardAvoidingView>

      <FocusedComposeModal
        canSubmit={canSubmit}
        controlMessage={controlMessage}
        draft={draft}
        draftRestored={draftRestored}
        modeLabel={getConversationModeLabel(selectedConversationMode)}
        modelAvailabilityLabel={
          selectedCatalogEntry ? getProviderAvailabilityLabel(selectedCatalogEntry.readiness) : null
        }
        modelAvailabilityTone={
          selectedCatalogEntry ? getProviderAvailabilityTone(selectedCatalogEntry.readiness) : "neutral"
        }
        modelLabel={getCompactModelLabel(selectedCatalogEntry)}
        onChangeDraft={setDraft}
        onClose={() => setShowComposeModal(false)}
        onOpenAddContext={() => setShowAddContextMenu(true)}
        onOpenConversationMode={() => setShowConversationModeSelector(true)}
        onOpenModel={() => setShowModelSelector(true)}
        onSubmit={() => void submit()}
        projectName={selectedProject?.name}
        providerSummary={selectedCatalogEntry ? selectedProviderSummary : "Choose a provider before you send."}
        runtimeTruth={getConversationModeRuntimeTruth(selectedConversationMode)}
        sending={sending}
        threadTitle={selectedChatSession?.title}
        updatingThreadPreferences={updatingThreadPreferences}
        visible={showComposeModal}
        overlays={
          <>
            <ContextSelectorModal
              detail="Planning and Fast are thread-local runtime biases. They currently adjust Flaude's prompt/runtime behavior, not hidden provider-native reasoning switches."
              onClose={() => setShowConversationModeSelector(false)}
              onSelect={(optionId) => {
                setShowConversationModeSelector(false);
                void updateThreadPreferences({
                  conversationMode: optionId === "fast" ? "fast" : "planning",
                });
              }}
              options={[
                {
                  detail: getConversationModeSummary("planning"),
                  id: "planning",
                  label: getConversationModeCapabilityHint("planning"),
                  labelTone: "primary",
                  meta: getConversationModeCostHint("planning"),
                  title: "Planning",
                },
                {
                  detail: getConversationModeSummary("fast"),
                  id: "fast",
                  label: getConversationModeCapabilityHint("fast"),
                  labelTone: "warning",
                  meta: getConversationModeCostHint("fast"),
                  title: "Fast",
                },
              ]}
              selectedId={selectedConversationMode}
              title="Conversation mode"
              visible={showConversationModeSelector}
            />

            <ContextSelectorModal
              detail="Every chat thread keeps its own provider and model. Switching here changes this thread, not the whole workspace."
              onClose={() => {
                setModelQuery("");
                setShowModelSelector(false);
              }}
              onSearchChange={setModelQuery}
              onSelect={(optionId) => {
                setModelQuery("");
                setShowModelSelector(false);
                void updateThreadPreferences({
                  selectedProviderModel: optionId,
                });
              }}
              options={providerSelectorOptions.filter((option) => {
                const normalizedQuery = modelQuery.trim().toLowerCase();
                if (!normalizedQuery) {
                  return true;
                }
                return [option.title, option.detail, option.meta]
                  .filter((value): value is string => Boolean(value))
                  .some((value) => value.toLowerCase().includes(normalizedQuery));
              })}
              searchPlaceholder="Search models"
              searchValue={modelQuery}
              selectedId={selectedProviderModel}
              title="Choose model"
              visible={showModelSelector}
            />

            <ContextSelectorModal
              detail={addContextModalDetail}
              onClose={() => setShowAddContextMenu(false)}
              onSelect={(optionId) => {
                setShowAddContextMenu(false);
                if (optionId === "media" || optionId === "mentions" || optionId === "workflows") {
                  addContextToDraft(optionId);
                }
              }}
              options={addContextOptions.map((option) => ({
                detail: option.detail,
                disabled: option.disabled,
                id: option.id,
                label: option.disabled ? "unavailable" : "ready",
                labelTone: option.disabled ? "neutral" : "primary",
                title: option.title,
              }))}
              title="Add context"
              visible={showAddContextMenu}
            />
          </>
        }
      />

      <ContextSelectorModal
        detail="This thread links to more than one CLI session. Pick the one you want to open."
        onClose={() => setShowLinkedTerminalSelector(false)}
        onSelect={(terminalSessionId) => {
          setShowLinkedTerminalSelector(false);
          router.push(
            buildRestorableSurfaceHref(
              "terminal",
              { terminalSessionId },
              { projectId: selectedProject?.id ?? null },
            ) as Href,
          );
        }}
        options={linkedTerminalSessions.map((terminalSession) => ({
          detail: terminalSession.lastCommandAt
            ? `last command ${formatRelativeTime(terminalSession.lastCommandAt)}`
            : "no command yet",
          id: terminalSession.id,
          label: terminalSession.status,
          labelTone: terminalSession.status === "running" ? "warning" : "neutral",
          meta: terminalSession.projectId === selectedProject?.id ? "current project" : undefined,
          title: terminalSession.title,
        }))}
        selectedId={linkedTerminalResolution.session?.id ?? null}
        title="Choose a CLI session"
        visible={showLinkedTerminalSelector}
      />

      <ContextSelectorModal
        detail="Planning and Fast are thread-local runtime biases. They currently adjust Flaude's prompt/runtime behavior, not hidden provider-native reasoning switches."
        onClose={() => setShowConversationModeSelector(false)}
        onSelect={(optionId) => {
          setShowConversationModeSelector(false);
          void updateThreadPreferences({
            conversationMode: optionId === "fast" ? "fast" : "planning",
          });
        }}
        options={[
          {
            detail: getConversationModeSummary("planning"),
            id: "planning",
            label: getConversationModeCapabilityHint("planning"),
            labelTone: "primary",
            meta: getConversationModeCostHint("planning"),
            title: "Planning",
          },
          {
            detail: getConversationModeSummary("fast"),
            id: "fast",
            label: getConversationModeCapabilityHint("fast"),
            labelTone: "warning",
            meta: getConversationModeCostHint("fast"),
            title: "Fast",
          },
        ]}
        selectedId={selectedConversationMode}
        title="Conversation mode"
        visible={showConversationModeSelector && !showComposeModal}
      />

      <ContextSelectorModal
        detail="Every chat thread keeps its own provider and model. Switching here changes this thread, not the whole workspace."
        onClose={() => {
          setModelQuery("");
          setShowModelSelector(false);
        }}
        onSearchChange={setModelQuery}
        onSelect={(optionId) => {
          setModelQuery("");
          setShowModelSelector(false);
          void updateThreadPreferences({
            selectedProviderModel: optionId,
          });
        }}
        options={providerSelectorOptions.filter((option) => {
          const normalizedQuery = modelQuery.trim().toLowerCase();
          if (!normalizedQuery) {
            return true;
          }
          return [option.title, option.detail, option.meta]
            .filter((value): value is string => Boolean(value))
            .some((value) => value.toLowerCase().includes(normalizedQuery));
        })}
        searchPlaceholder="Search models"
        searchValue={modelQuery}
        selectedId={selectedProviderModel}
        title="Choose model"
        visible={showModelSelector && !showComposeModal}
      />

      {/* Standalone Add Context modal (compact composer path) */}
      <ContextSelectorModal
        detail={addContextModalDetail}
        onClose={() => setShowAddContextMenu(false)}
        onSelect={(optionId) => {
          setShowAddContextMenu(false);
          if (optionId === "media" || optionId === "mentions" || optionId === "workflows") {
            addContextToDraft(optionId);
          }
        }}
        options={addContextOptions.map((option) => ({
          detail: option.detail,
          disabled: option.disabled,
          id: option.id,
          label: option.disabled ? "unavailable" : "ready",
          labelTone: option.disabled ? "neutral" : "primary",
          title: option.title,
        }))}
        title="Add context"
        visible={showAddContextMenu && !showComposeModal}
      />

      <ContextSelectorModal
        detail="Projects stay collapsible in the overflow sidebar, but routine thread switching should work from this lighter picker."
        emptyDetail="Create or reopen a chat thread to make it selectable here."
        onClose={() => {
          setThreadQuery("");
          setShowThreadSelector(false);
        }}
        onSearchChange={setThreadQuery}
        onSelect={(threadId) => {
          if (!workspaceId) {
            return;
          }
          const selectedThread = filteredProjectThreadGroups
            .flatMap((group) => group.threads)
            .find((thread) => thread.id === threadId);
          setChatSessionId(workspaceId, threadId);
          if (selectedThread?.projectId) {
            setProjectId(workspaceId, selectedThread.projectId);
          }
          setThreadQuery("");
          setShowThreadSelector(false);
        }}
        options={filteredProjectThreadGroups.flatMap((group) =>
          group.threads.map((thread) => {
            const activeThreadJobs = (jobsQuery.data?.jobs ?? []).filter(
              (job) => job.chatSessionId === thread.id && activeChatJobStatuses.has(job.status),
            );
            return {
              detail: `updated ${formatRelativeTime(thread.updatedAt)}`,
              id: thread.id,
              label:
                thread.id === selectedChatSession?.id
                  ? "current"
                  : activeThreadJobs.length > 0
                    ? `${activeThreadJobs.length} active`
                    : thread.providerId,
              labelTone:
                thread.id === selectedChatSession?.id
                  ? "primary"
                  : activeThreadJobs.length > 0
                    ? "warning"
                    : "neutral",
              meta: group.projectName,
              title: thread.title,
            };
          }),
        )}
        searchPlaceholder="Search projects or threads"
        searchValue={threadQuery}
        selectedId={selectedChatSession?.id ?? null}
        title="Projects & threads"
        visible={showThreadSelector}
      />

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton
              onPress={() => {
                pendingAiDisclosureRef.current = null;
                setShowAiDisclosure(false);
              }}
              size="compact"
              tone="secondary"
            >
              Cancel
            </ActionButton>
            <ActionButton onPress={() => void acceptAiDisclosure()} size="compact" tone="primary">
              I understand
            </ActionButton>
          </InlineRow>
        }
        detail={
          activeAiDisclosureTarget
            ? getAiDisclosureDetail(activeAiDisclosureTarget)
            : "This provider will receive the next turn before Flaude can answer it."
        }
        onClose={() => {
          pendingAiDisclosureRef.current = null;
          setShowAiDisclosure(false);
        }}
        title={activeAiDisclosureTarget ? getAiDisclosureTitle(activeAiDisclosureTarget) : "Before sending"}
        visible={showAiDisclosure}
      >
        {activeAiDisclosureTarget ? (
          <Card compact variant="subtle">
            <InlineRow>
              {getAiDisclosurePills(activeAiDisclosureTarget).map((pill) => (
                <Pill key={pill} tone="primary">
                  {pill}
                </Pill>
              ))}
            </InlineRow>
            <Muted>
              This prompt is shown once per workspace and provider so the first live provider turn stays explicit without becoming repetitive.
            </Muted>
          </Card>
        ) : null}
      </BottomCardModal>

      <SideBarModal
        onClose={() => setShowSidebar(false)}
        visible={showSidebar}
      >
        <View style={{ gap: 24, paddingHorizontal: 16, paddingTop: 8 }}>
          <Heading level={2}>Workspace: {workspaceLabel}</Heading>
          
          <ActionButton
            onPress={() => {
              setShowSidebar(false);
              setShowCreateProject(true);
            }}
            tone="primary"
          >
            <Feather name="plus" size={16} color="#fff" /> New Project
          </ActionButton>

          <View style={{ gap: 16 }}>
            {projectThreadGroups.map((group) => {
              const collapsed = collapsedChatProjectIds.includes(group.groupId);
              const projectJobs = jobsQuery.data?.jobs?.filter(j => j.projectId === group.groupId) ?? [];
              const projectRecentDeployments = getRecentDeploymentsForProject(group.groupId, projectJobs);

              return (
                <View key={group.groupId} style={{ gap: 8 }}>
                  <InlineRow>
                    <View style={{ flex: 1 }}>
                      <Heading level={3}>{group.projectName}</Heading>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <ActionButton
                        onPress={() => {
                          setShowSidebar(false);
                          router.push({
                            pathname: "/project/[id]",
                            params: { id: group.groupId },
                          } as Href);
                        }}
                        size="compact"
                        tone="ghost"
                      >
                        <Feather name="edit-2" size={14} color={tokens.textMuted} />
                      </ActionButton>
                      <ActionButton
                        onPress={() => {
                          if (!workspaceId) {
                            return;
                          }
                          setProjectId(workspaceId, group.groupId);
                          setChatSessionId(workspaceId, null);
                          setActivePanel("conversation");
                          setShowSidebar(false);
                          setShowComposeModal(true);
                        }}
                        size="compact"
                        tone="secondary"
                      >
                        <Feather name="plus" size={14} color={tokens.secondaryButtonText} /> Thread
                      </ActionButton>
                      <ActionButton onPress={() => toggleProjectGroup(group.groupId)} size="compact" tone="ghost">
                        <Feather name={collapsed ? "chevron-down" : "chevron-up"} size={16} color={tokens.textMuted} />
                      </ActionButton>
                    </View>
                  </InlineRow>
                  
                  {!collapsed ? (
                    <View style={{ gap: 6 }}>
                      {group.threads.length > 0 && <Text style={{ fontFamily: tokens.fontStrong, fontSize: 10, color: tokens.textMuted, marginTop: 4 }}>CHATS</Text>}
                      {group.threads.map((thread) => {
                        const threadJobs = (jobsQuery.data?.jobs ?? []).filter((job) => job.chatSessionId === thread.id);
                        const activeThreadJobs = threadJobs.filter((job) => activeChatJobStatuses.has(job.status));
                        return (
                          <ListRow
                            key={thread.id}
                            accessory={
                              <Pill tone={thread.id === selectedChatSession?.id ? "primary" : activeThreadJobs.length > 0 ? "warning" : "neutral"}>
                                {thread.id === selectedChatSession?.id ? "current" : activeThreadJobs.length > 0 ? `${activeThreadJobs.length} active` : thread.providerId}
                              </Pill>
                            }
                            detail={[
                              thread.projectId ? overviewQuery.data?.projects.find((project) => project.id === thread.projectId)?.name ?? group.projectName : group.projectName,
                              `updated ${formatRelativeTime(thread.updatedAt)}`,
                            ].join(" · ")}
                            onPress={() => {
                              if (!workspaceId) return;
                              setChatSessionId(workspaceId, thread.id);
                              if (thread.projectId) {
                                setProjectId(workspaceId, thread.projectId);
                              }
                              setShowSidebar(false);
                            }}
                            title={thread.title}
                          />
                        );
                      })}
                      {projectRecentDeployments.length > 0 && (
                        <>
                          <View style={{ height: 1, backgroundColor: tokens.border, marginVertical: 4 }} />
                          <Text style={{ fontFamily: tokens.fontStrong, fontSize: 10, color: tokens.textMuted }}>DEPLOYMENTS / TERMINALS</Text>
                        </>
                      )}
                      {projectRecentDeployments.map((deployment) => (
                        <ListRow
                          key={deployment.id}
                          accessory={<Pill tone={getJobStatusTone(deployment.status)}>{deployment.status}</Pill>}
                          detail={`deployment · ${formatRelativeTime(deployment.createdAt)}`}
                          onPress={() => {
                            router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(deployment.id)}` as any);
                            setShowSidebar(false);
                          }}
                          title={buildJobSummary(deployment)}
                        />
                      ))}
                      {!group.threads.length && !projectRecentDeployments.length ? (
                        <Muted>No threads or deployments for this project yet.</Muted>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
            {!projectThreadGroups.length ? (
              <NoticeCard title="No projects yet" tone="neutral">
                Start with New Project, then open a thread when the workspace has somewhere concrete to work.
              </NoticeCard>
            ) : null}
          </View>
        </View>
      </SideBarModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton
              onPress={() => {
                setCreateProjectMessage(null);
                setShowCreateProject(false);
              }}
              size="compact"
              tone="secondary"
            >
              Cancel
            </ActionButton>
            <ActionButton
              disabled={!workspaceId || !newProjectName.trim() || creatingProject}
              onPress={() => void createProject()}
              size="compact"
              tone="primary"
            >
              {creatingProject ? "Creating..." : "Create project"}
            </ActionButton>
          </InlineRow>
        }
        detail="Create the project first so every new thread can attach to a real workspace scope."
        onClose={() => {
          setCreateProjectMessage(null);
          setShowCreateProject(false);
        }}
        title="New Project"
        visible={showCreateProject}
      >
        <Field
          autoCapitalize="words"
          onChangeText={setNewProjectName}
          placeholder="Project name"
          value={newProjectName}
        />
        <InlineRow>
          <ActionButton onPress={() => setNewProjectType("website")} size="compact" tone={newProjectType === "website" ? "primary" : "secondary"}>
            Website
          </ActionButton>
          <ActionButton onPress={() => setNewProjectType("cloud-service")} size="compact" tone={newProjectType === "cloud-service" ? "primary" : "secondary"}>
            Cloud service
          </ActionButton>
          <ActionButton onPress={() => setNewProjectType("mobile-app")} size="compact" tone={newProjectType === "mobile-app" ? "primary" : "secondary"}>
            Mobile app
          </ActionButton>
        </InlineRow>
        {createProjectMessage ? (
          <NoticeCard title="Project creation failed" tone="danger">
            {createProjectMessage}
          </NoticeCard>
        ) : null}
      </BottomCardModal>
    </SafeAreaView>
  );
}

function ChatTranscript({
  chatSessionId,
  onEditMessage,
  screenActive,
}: { chatSessionId: string | null; onEditMessage: (text: string) => void; screenActive: boolean }) {
  const queryClient = useQueryClient();
  const [streamingText, setStreamingText] = useState("");
  const [showFullTranscript, setShowFullTranscript] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const chatSessionQuery = useQuery({
    enabled: screenActive && Boolean(chatSessionId),
    queryFn: () => api.fetchChatSession(chatSessionId!),
    queryKey: ["chatSession", chatSessionId],
  });
  const realtime = useRealtimeSubscription("chat_session", chatSessionId, {
    enabled: screenActive && Boolean(chatSessionId),
  });

  useEffect(() => {
    const latest = realtime.latest;
    if (!latest) {
      return;
    }
    if (latest.eventType === "chat.delta") {
      setStreamingText((current) => `${current}${String(latest.payload.delta ?? "")}`);
      return;
    }
    if (latest.eventType === "chat.completed") {
      void queryClient.invalidateQueries({ queryKey: ["chatSession", chatSessionId] });
      setStreamingText("");
    }
  }, [chatSessionId, queryClient, realtime.latest]);

  // Auto-scroll to bottom whenever messages or streaming text changes
  const scrollToBottom = useCallback(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, []);

  useEffect(() => {
    const timer = setTimeout(scrollToBottom, 80);
    return () => clearTimeout(timer);
  }, [streamingText, scrollToBottom]);

  const messages = chatSessionQuery.data?.messages ?? [];
  const transcriptWindow = useMemo(() => buildTranscriptWindow(messages, 6), [messages]);
  useEffect(() => {
    if (messages.length > 0) {
      const timer = setTimeout(scrollToBottom, 80);
      return () => clearTimeout(timer);
    }
  }, [messages.length, scrollToBottom]);

  function copyMessage(id: string, content: string) {
    Clipboard.setString(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  const { tokens } = useThemeStyles();
  const visibleMessages = showFullTranscript ? messages : transcriptWindow.visibleItems;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        assistantBubble: {
          alignSelf: "flex-start",
          backgroundColor: tokens.cardSubtle,
          maxWidth: "96%",
        },
        messageBubble: {
          borderColor: tokens.border,
          borderRadius: 16,
          borderWidth: 1,
          gap: 4,
          paddingHorizontal: 12,
          paddingVertical: 10,
        },
        messageRole: {
          color: tokens.textMuted,
          fontFamily: tokens.fontStrong,
          fontSize: 11,
          fontWeight: "600",
          textTransform: "uppercase",
        },
        messageText: {
          color: tokens.text,
          fontFamily: tokens.fontProse,
          fontSize: 14,
          fontWeight: "400",
          lineHeight: 20,
        },
        userBubble: {
          alignSelf: "flex-end",
          backgroundColor: tokens.pillPrimaryBg,
          borderColor: tokens.pillPrimaryBorder,
          maxWidth: "88%",
        },
        bubbleActions: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 10,
          marginTop: 4,
          opacity: 0.55,
        },
      }),
    [tokens],
  );

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: 12, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {streamingText ? <Pill tone="primary">{realtime.status}</Pill> : null}
      {chatSessionQuery.error instanceof Error ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => void chatSessionQuery.refetch()} size="compact" tone="secondary">
              Retry transcript
            </ActionButton>
          }
          title="Transcript unavailable"
          tone="danger"
        >
          {chatSessionQuery.error.message}
        </NoticeCard>
      ) : null}
      {realtime.status === "reconnecting" || realtime.status === "offline" ? (
        <NoticeCard title={realtime.status === "offline" ? "Stream offline" : "Reconnecting"} tone={realtime.status === "offline" ? "danger" : "warning"}>
          {realtime.status === "offline"
            ? "Live stream offline. Refresh if the latest turn feels stale."
            : "Reconnecting — durable transcript is authoritative."}
        </NoticeCard>
      ) : null}
      {!messages.length && !streamingText ? (
        <NoticeCard title={getEmptySurfacePrompt("chat").title} tone="neutral">
          {getEmptySurfacePrompt("chat").detail}
        </NoticeCard>
      ) : null}
      {transcriptWindow.hiddenCount > 0 ? (
        <Pressable
          onPress={() => setShowFullTranscript(true)}
          style={{ paddingVertical: 6, alignItems: "center" }}
        >
          <Muted>{transcriptWindow.hiddenCount} earlier messages hidden</Muted>
        </Pressable>
      ) : null}
      {visibleMessages.map((message) => {
        const isCopied = copiedId === message.id;
        const isUser = message.role !== "assistant";
        return (
          <Pressable
            key={message.id}
            onLongPress={() => copyMessage(message.id, message.content)}
            delayLongPress={380}
            style={[styles.messageBubble, isUser ? styles.userBubble : styles.assistantBubble]}
          >
            <Text style={styles.messageRole}>{isUser ? "You" : "Assistant"}</Text>
            {!isUser ? (
              <AssistantMessageContent content={message.content} />
            ) : (
              <Text style={styles.messageText}>{message.content}</Text>
            )}
            <View style={styles.bubbleActions}>
              {isUser ? (
                <Pressable hitSlop={8} onPress={() => onEditMessage(message.content)} style={{ padding: 2 }}>
                  <Feather name="edit-2" size={12} color={tokens.textMuted} />
                </Pressable>
              ) : null}
              <Pressable hitSlop={8} onPress={() => copyMessage(message.id, message.content)} style={{ padding: 2 }}>
                <Feather name={isCopied ? "check" : "copy"} size={12} color={isCopied ? tokens.pillSuccessText : tokens.textMuted} />
              </Pressable>
            </View>
          </Pressable>
        );
      })}
      {streamingText ? (
        <View style={[styles.messageBubble, styles.assistantBubble]}>
          <Text style={styles.messageRole}>Assistant</Text>
          <AssistantMessageContent content={streamingText} streaming />
          <View style={styles.bubbleActions}>
            <Pressable hitSlop={8} onPress={() => copyMessage("streaming", streamingText)} style={{ padding: 2 }}>
              <Feather name={copiedId === "streaming" ? "check" : "copy"} size={12} color={copiedId === "streaming" ? tokens.pillSuccessText : tokens.textMuted} />
            </Pressable>
          </View>
        </View>
      ) : null}
      {transcriptWindow.totalCount > 6 ? (
        <ActionButton onPress={() => setShowFullTranscript((c) => !c)} tone="secondary" size="compact">
          {showFullTranscript ? "Show recent only" : `Show all ${transcriptWindow.totalCount} messages`}
        </ActionButton>
      ) : null}
      {chatSessionId ? (
        <View style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: tokens.cardSubtle,
          borderColor: tokens.border,
          borderWidth: 1,
          borderRadius: 12,
          paddingHorizontal: 12,
          paddingVertical: 8,
          gap: 8,
        }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 12, color: tokens.text, fontWeight: "600" }}>Durable session</Text>
            <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.textMuted }} numberOfLines={1}>Reconnects reopen the same transcript.</Text>
          </View>
          <Pill tone="neutral">{messages.length + (streamingText ? 1 : 0)} items</Pill>
        </View>
      ) : null}
    </ScrollView>
  );
}
