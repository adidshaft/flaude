import { type ComponentProps, useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import {
  ActionButton,
  BottomDock,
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
  SideBarModal,
  useThemeStyles,
} from "../../src/components/primitives";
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
import { buildTranscriptBlocks, extractFileReferences } from "../../src/lib/chat-transcript";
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
  getProjectIdForChatSession,
  resolveSelectedChatSessionId,
  resolveSelectedProjectId,
} from "../../src/lib/work-context";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";

const defaultChatDraft = "Design a safe mobile-first coding flow for this workspace.";
const draftPersistDelayMs = 350;

type ChatPanel = "conversation" | "terminal";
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
  const [modelQuery, setModelQuery] = useState("");
  const [threadQuery, setThreadQuery] = useState("");
  const [updatingThreadPreferences, setUpdatingThreadPreferences] = useState(false);
  const [controlMessage, setControlMessage] = useState<string | null>(null);
  const chatSessionId = workContext.chatSessionId;
  const collapsedChatProjectIds = workContext.collapsedChatProjectIds;
  const selectedProjectId = workContext.projectId;
  const selectedJobId = workContext.activeJobId;
  const draftLineCount = useMemo(
    () => Math.max(1, draft.split(/\r\n|\r|\n/).length),
    [draft],
  );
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
  const selectedProjectSummary = selectedProject ? getProjectSurfaceSummary(selectedProject) : null;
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

  async function ensureChatSession() {
    if (chatSessionId || !workspaceId || !selectedCatalogEntry) {
      return chatSessionId;
    }
    const created = await api.createChatSession(workspaceId, {
      conversationMode: selectedConversationMode,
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

    const ensuredChatSessionId = await ensureChatSession();
    if (!ensuredChatSessionId) {
      return;
    }
    setSending(true);
    try {
      await api.sendChatMessage(ensuredChatSessionId, draft, createNonce("chat"));
      setDraft("");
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
      setShowComposeModal(false);
    } finally {
      setSending(false);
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
      router.push({
        pathname: "/(tabs)/terminal",
        params: selectedProject?.id ? { projectId: selectedProject.id } : {},
      });
      return;
    }

    if (linkedTerminalResolution.kind === "multiple") {
      setShowLinkedTerminalSelector(true);
      return;
    }

    router.push(`/(tabs)/terminal?terminalSessionId=${encodeURIComponent(linkedTerminalResolution.session.id)}`);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexDirection: "row", alignItems: "center" }}>
          <ActionButton onPress={() => setShowSidebar(true)} tone="secondary" size="compact">
            <Feather name="menu" size={18} color={tokens.text} />
          </ActionButton>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={{ fontFamily: tokens.fontStrong, fontSize: 16, color: tokens.text, fontWeight: "700" }} numberOfLines={1}>
              {selectedChatSession?.title ?? selectedProject?.name ?? "Chat"}
            </Text>
            <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontProse, fontSize: 12, lineHeight: 16 }} numberOfLines={1}>
              {selectedProject ? selectedProject.name : "Workspace-wide"} · {selectedChatSession ? `updated ${formatRelativeTime(selectedChatSession.updatedAt)}` : "new lane"}
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ gap: 16, padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <Card compact variant="subtle">
            <InlineRow>
              <Heading level={3}>Current lane</Heading>
              {selectedChatSession ? <Pill tone="primary">open</Pill> : <Pill tone="neutral">new</Pill>}
              {selectedProject ? <Pill tone="neutral">{selectedProject.name}</Pill> : null}
            </InlineRow>
            <Muted>
              Chat stays conversation-first, but project, thread, CLI, and deployment jumps should stay within one or two taps.
            </Muted>
            <InlineRow>
              <ActionButton onPress={() => setShowThreadSelector(true)} size="compact" tone="secondary">
                Threads
              </ActionButton>
              <ActionButton onPress={openLinkedTerminal} size="compact" tone="secondary">
                <Feather name="terminal" size={14} color={tokens.text} /> CLI
              </ActionButton>
              {selectedProject && (
                <ActionButton
                  onPress={() => router.push(`/project/${encodeURIComponent(selectedProject.id)}`)}
                  size="compact"
                  tone="secondary"
                >
                  <Feather name="upload-cloud" size={14} color={tokens.text} /> Deploy
                </ActionButton>
              )}
            </InlineRow>
            {primaryThreads.length ? (
              <InlineRow>
                {primaryThreads.map((entry) => (
                  <ActionButton
                    key={entry.thread.id}
                    onPress={() => {
                      if (!workspaceId) {
                        return;
                      }
                      setChatSessionId(workspaceId, entry.thread.id);
                      if (entry.thread.projectId) {
                        setProjectId(workspaceId, entry.thread.projectId);
                      }
                    }}
                    size="compact"
                    tone={entry.thread.id === selectedChatSession?.id ? "primary" : "secondary"}
                  >
                    {entry.thread.title}
                  </ActionButton>
                ))}
              </InlineRow>
            ) : null}
          </Card>

          {!chatSessionId && activePanel === "conversation" ? (
            <NoticeCard
              action={
                <ActionButton onPress={() => setShowThreadSelector(true)} tone="secondary">
                  Pick a thread
                </ActionButton>
              }
              title="Start or reopen a chat lane"
              tone="neutral"
            >
              Open a recent project thread, or send a new prompt below and Flaude will create a durable chat lane for this workspace.
            </NoticeCard>
          ) : null}

          {selectedProject || linkedTerminalSessions.length || recentDeployments.length ? (
            <ContextChipRow
              chips={[
                ...(selectedProject
                  ? [
                      {
                        label: "Project",
                        onPress: () => router.push(`/project/${encodeURIComponent(selectedProject.id)}`),
                        tone: "primary" as const,
                        value: selectedProject.name,
                      },
                    ]
                  : []),
                ...(linkedTerminalSessions[0]
                  ? [
                      {
                        label: linkedTerminalResolution.kind === "multiple" ? "CLI links" : "Linked CLI",
                        onPress: openLinkedTerminal,
                        tone:
                          linkedTerminalResolution.session?.status === "running"
                            ? ("warning" as const)
                            : ("neutral" as const),
                        value:
                          linkedTerminalResolution.kind === "multiple"
                            ? `${linkedTerminalResolution.sessionCount} sessions`
                            : linkedTerminalSessions[0].title,
                      },
                    ]
                  : []),
                ...(recentDeployments[0]
                  ? [
                      {
                        label: "Deployment",
                        onPress: () => router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(recentDeployments[0].id)}`),
                        tone: getJobStatusTone(recentDeployments[0].status),
                        value: recentDeployments[0].type,
                      },
                    ]
                  : []),
                ]}
                detail="Linked context stays secondary to the transcript, but it should still be tappable when the conversation references active work."
                showHelperText={false}
                title="Linked context"
              />
          ) : null}

          {!workspaceId ? (
            <NoticeCard title="Workspace unavailable" tone="warning">
              Pick a workspace before opening a durable chat lane or watching terminal output.
            </NoticeCard>
          ) : null}
          {overviewQuery.error instanceof Error ? (
            <NoticeCard
              action={
                <ActionButton onPress={() => void overviewQuery.refetch()} size="compact" tone="secondary">
                  Retry workspace
                </ActionButton>
              }
              title="Workspace summary unavailable"
              tone="danger"
            >
              {overviewQuery.error.message}
            </NoticeCard>
          ) : null}
          {providersQuery.error instanceof Error ? (
            <NoticeCard
              action={
                <ActionButton onPress={() => void providersQuery.refetch()} size="compact" tone="secondary">
                  Retry providers
                </ActionButton>
              }
              title="Provider status unavailable"
              tone="danger"
            >
              {providersQuery.error.message}
            </NoticeCard>
          ) : null}
          {jobsQuery.error instanceof Error ? (
            <NoticeCard
              action={
                <ActionButton onPress={() => void jobsQuery.refetch()} size="compact" tone="secondary">
                  Retry terminal
                </ActionButton>
              }
              title="Run watch unavailable"
              tone="danger"
            >
              {jobsQuery.error.message}
            </NoticeCard>
          ) : null}

          <Card compact variant="subtle">
            <InlineRow>
              <Pill tone={providersQuery.isError ? "danger" : providersQuery.data?.runtimeMode === "live" ? "success" : "warning"}>
                {providersQuery.isLoading
                  ? "Checking providers"
                  : providersQuery.isError
                    ? "Provider sync failed"
                    : getRuntimeModeLabel(providersQuery.data?.runtimeMode ?? "mock")}
              </Pill>
              {selectedCatalogEntry ? (
                <Pill tone={getProviderAvailabilityTone(selectedCatalogEntry.readiness)}>
                  {getProviderAvailabilityLabel(selectedCatalogEntry.readiness)}
                </Pill>
              ) : null}
              <Pill tone={watchedJob ? watchedJobStatusTone : "neutral"}>{watchedJob ? watchedJobStatusLabel : "terminal idle"}</Pill>
              {shouldFetchUsageDetail && pendingSpendCents > 0 ? (
                <Pill tone="warning">{formatMoney(pendingSpendCents)} pending</Pill>
              ) : null}
            </InlineRow>
            <Muted>{selectedCatalogEntry ? getProviderActionLabel(selectedCatalogEntry.readiness) : "Choose a model for this thread near the composer below."}</Muted>
            <InlineRow>
              <Pill tone="neutral">{selectedModelMetadata}</Pill>
              <Pill tone="neutral">{selectedModeMetadata}</Pill>
            </InlineRow>
            <Muted>
              {selectedCatalogEntry
                ? `${getProviderCredentialPostureLabel(selectedCatalogEntry)} · ${getProviderBillingPostureLabel(selectedCatalogEntry.readiness)}`
                : "Usage remains in More / Usage. Chat only shows compact cost and readiness posture here."}
            </Muted>
          </Card>



          <Card compact variant="subtle">
            <Heading>Open a lane</Heading>
            <Muted>Chat remains the source of intent. CLI visibility stays nearby, but direct terminal work still lives in the CLI tab.</Muted>
            <InlineRow>
              <ActionButton onPress={() => setActivePanel("conversation")} size="compact" tone={activePanel === "conversation" ? "primary" : "secondary"}>
                Chat
              </ActionButton>
              <ActionButton onPress={() => setActivePanel("terminal")} size="compact" tone={activePanel === "terminal" ? "primary" : "secondary"}>
                Terminal
              </ActionButton>
            </InlineRow>
          </Card>

          {activePanel === "conversation" ? (
            <Card>
              <ChatTranscript chatSessionId={chatSessionId} screenActive={screenActive} />
            </Card>
          ) : null}

          {activePanel === "terminal" ? (
            <>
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
                      router.push(`/(tabs)/terminal?terminalSessionId=${encodeURIComponent(terminalSession.id)}`)
                    }
                    title={`Open ${terminalSession.title}`}
                  />
                ))}
              </Card>
            </>
          ) : null}
        </ScrollView>

        <BottomDock>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <InlineRow>
              <ComposerControlChip
                icon="sliders"
                onPress={() => setShowConversationModeSelector(true)}
                text={getConversationModeLabel(selectedConversationMode)}
              />
              <ComposerControlChip
                icon="cpu"
                onPress={() => setShowModelSelector(true)}
                text={getCompactModelLabel(selectedCatalogEntry)}
              />
              <ComposerControlChip
                icon="plus-circle"
                onPress={() => setShowAddContextMenu(true)}
                text="Add context"
              />
              <ComposerControlChip
                icon="maximize-2"
                onPress={() => setShowComposeModal(true)}
                text={draft.trim().length > 140 || draftLineCount > 3 ? "Focus compose" : "Expand"}
              />
            </InlineRow>
          </ScrollView>
          <InlineRow>
            <Pill tone="neutral">{selectedConversationMode === "planning" ? "planning bias" : "fast bias"}</Pill>
            <Pill tone={selectedCatalogEntry ? getProviderAvailabilityTone(selectedCatalogEntry.readiness) : "neutral"}>
              {selectedCatalogEntry ? getModelCostClass(selectedCatalogEntry.costTier) : "Pending"}
            </Pill>
            {selectedCatalogEntry ? (
              <Pill tone={getProviderAvailabilityTone(selectedCatalogEntry.readiness)}>
                {getProviderAvailabilityLabel(selectedCatalogEntry.readiness)}
              </Pill>
            ) : null}
          </InlineRow>
          <InlineRow>
            {selectedProject ? <Pill tone="neutral">{selectedProject.name}</Pill> : null}
            {selectedChatSession ? <Pill tone="primary">durable thread</Pill> : <Pill tone="neutral">new lane</Pill>}
            {selectedJobId ? <Pill tone="neutral">terminal linked</Pill> : null}
            {!draftRestored ? <Muted>Restoring draft...</Muted> : null}
            {updatingThreadPreferences ? <Muted>Updating thread controls…</Muted> : null}
          </InlineRow>
          {controlMessage ? <Muted>{controlMessage}</Muted> : null}
          {selectedCatalogEntry ? <Muted>{`${selectedProviderSummary} · ${selectedModelMetadata}`}</Muted> : null}
          <Muted>{getConversationModeRuntimeTruth(selectedConversationMode)}</Muted>
          <View style={{ alignItems: "flex-end", flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Field
                multiline
                numberOfLines={3}
                onChangeText={setDraft}
                placeholder="Tell Flaude what to inspect, code, or run in natural language..."
                style={{ maxHeight: 148, minHeight: 88, textAlignVertical: "top" }}
                value={draft}
              />
              <InlineRow>
                <Muted>
                  {draftLineCount} line{draftLineCount === 1 ? "" : "s"} in draft
                </Muted>
                <ActionButton onPress={() => setShowComposeModal(true)} size="compact" tone="secondary">
                  {draft.trim().length > 140 || draftLineCount > 3 ? "Focus compose" : "Expand"}
                </ActionButton>
              </InlineRow>
            </View>
            <ActionButton disabled={!canSubmit} onPress={() => void submit()} size="compact">
              {sending ? "..." : "Send"}
            </ActionButton>
          </View>
        </BottomDock>
      </KeyboardAvoidingView>

      <Modal animationType="slide" onRequestClose={() => setShowComposeModal(false)} visible={showComposeModal}>
        <SafeAreaView style={{ backgroundColor: tokens.background, flex: 1 }}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
            <View style={{ flex: 1, gap: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
              <InlineRow>
                <ActionButton onPress={() => setShowComposeModal(false)} size="compact" tone="secondary">
                  Close
                </ActionButton>
                <View style={{ flex: 1 }}>
                  <Text
                    numberOfLines={1}
                    style={{ color: tokens.text, fontFamily: tokens.fontStrong, fontSize: 17, fontWeight: "700" }}
                  >
                    Full-screen compose
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: tokens.textMuted,
                      fontFamily: tokens.fontProse,
                      fontSize: 12,
                      lineHeight: 16,
                    }}
                  >
                    {selectedChatSession?.title ?? "New lane"} · {selectedProject?.name ?? "Workspace-wide"}
                  </Text>
                </View>
                <ActionButton disabled={!canSubmit} onPress={() => void submit()} size="compact">
                  {sending ? "Sending..." : "Send"}
                </ActionButton>
              </InlineRow>

              <Card compact variant="subtle">
                <InlineRow>
                  {selectedProject ? <Pill tone="primary">{selectedProject.name}</Pill> : <Pill tone="neutral">Workspace-wide</Pill>}
                  <Pill tone="neutral">{getConversationModeLabel(selectedConversationMode)}</Pill>
                  <Pill tone={selectedCatalogEntry ? getProviderAvailabilityTone(selectedCatalogEntry.readiness) : "neutral"}>
                    {getCompactModelLabel(selectedCatalogEntry)}
                  </Pill>
                </InlineRow>
                <Muted>
                  Longer prompts can expand here without hiding the current lane. The transcript remains durable, and unsupported attachments still stay clearly gated.
                </Muted>
                <InlineRow>
                  <ComposerControlChip
                    icon="sliders"
                    onPress={() => setShowConversationModeSelector(true)}
                    text={getConversationModeLabel(selectedConversationMode)}
                  />
                  <ComposerControlChip
                    icon="cpu"
                    onPress={() => setShowModelSelector(true)}
                    text={getCompactModelLabel(selectedCatalogEntry)}
                  />
                  <ComposerControlChip
                    icon="plus-circle"
                    onPress={() => setShowAddContextMenu(true)}
                    text="Add context"
                  />
                </InlineRow>
              </Card>

              <View style={{ flex: 1, gap: 10 }}>
                <Field
                  multiline
                  onChangeText={setDraft}
                  placeholder="Tell Flaude what to inspect, code, or run in natural language..."
                  style={{ flex: 1, minHeight: 320, paddingTop: 14, textAlignVertical: "top" }}
                  value={draft}
                />
                <InlineRow>
                  <Pill tone="neutral">
                    {draftLineCount} line{draftLineCount === 1 ? "" : "s"}
                  </Pill>
                  {selectedCatalogEntry ? (
                    <Pill tone={getProviderAvailabilityTone(selectedCatalogEntry.readiness)}>
                      {getProviderAvailabilityLabel(selectedCatalogEntry.readiness)}
                    </Pill>
                  ) : null}
                </InlineRow>
                <Muted>{selectedCatalogEntry ? selectedProviderSummary : "Choose a provider before you send."}</Muted>
                <Muted>{getConversationModeRuntimeTruth(selectedConversationMode)}</Muted>
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <ContextSelectorModal
        detail="This thread links to more than one CLI session. Pick the one you want to open."
        onClose={() => setShowLinkedTerminalSelector(false)}
        onSelect={(terminalSessionId) => {
          setShowLinkedTerminalSelector(false);
          router.push(`/(tabs)/terminal?terminalSessionId=${encodeURIComponent(terminalSessionId)}`);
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
        detail="Add context uses real mobile-safe inputs only. Unsupported inputs stay clearly gated instead of pretending to attach hidden data."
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

      <ContextSelectorModal
        detail="Projects stay collapsible in the overflow sidebar, but routine thread switching should work from this lighter picker."
        emptyDetail="Create or reopen a chat lane to make it selectable here."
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

      <SideBarModal
        onClose={() => setShowSidebar(false)}
        visible={showSidebar}
      >
        <View style={{ gap: 24 }}>
          <Heading level={2}>Workspace</Heading>
          
          <ActionButton
            onPress={() => {
              if (!workspaceId) return;
              setChatSessionId(workspaceId, null);
              setShowSidebar(false);
            }}
            tone="primary"
          >
            <Feather name="plus" size={16} color="#fff" /> New Thread
          </ActionButton>

          <View style={{ gap: 16 }}>
            {projectThreadGroups.map((group) => {
              const collapsed = collapsedChatProjectIds.includes(group.groupId);
              const projectJobs = jobsQuery.data?.jobs?.filter(j => j.projectId === group.groupId) ?? [];
              const projectRecentDeployments = getRecentDeploymentsForProject(group.groupId, projectJobs);

              return (
                <View key={group.groupId} style={{ gap: 8 }}>
                  <InlineRow>
                    <Heading level={3}>{group.projectName}</Heading>
                    <ActionButton onPress={() => toggleProjectGroup(group.groupId)} size="compact" tone="secondary">
                      {collapsed ? "Expand" : "Collapse"}
                    </ActionButton>
                  </InlineRow>
                  
                  {!collapsed ? (
                    <View style={{ gap: 6 }}>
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
                      {projectRecentDeployments.map((deployment) => (
                        <ListRow
                          key={deployment.id}
                          accessory={<Pill tone={getJobStatusTone(deployment.status)}>{deployment.status}</Pill>}
                          detail={`deployment · ${formatRelativeTime(deployment.createdAt)}`}
                          onPress={() => {
                            router.push(`/(tabs)/terminal?jobId=${encodeURIComponent(deployment.id)}`);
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
                Send the first prompt from Chat or create a project elsewhere to open the first durable thread.
              </NoticeCard>
            ) : null}
          </View>
        </View>
      </SideBarModal>
    </SafeAreaView>
  );
}

function ChatTranscript({
  chatSessionId,
  screenActive,
}: { chatSessionId: string | null; screenActive: boolean }) {
  const queryClient = useQueryClient();
  const [streamingText, setStreamingText] = useState("");
  const [showFullTranscript, setShowFullTranscript] = useState(false);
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

  const { tokens } = useThemeStyles();
  const messages = chatSessionQuery.data?.messages ?? [];
  const visibleMessages = showFullTranscript ? messages : messages.slice(-6);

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
          fontSize: 12,
          fontWeight: "600",
          textTransform: "uppercase",
        },
        messageText: {
          color: tokens.text,
          fontFamily: tokens.fontProse,
          fontSize: 15,
          fontWeight: "400",
          lineHeight: 22,
        },
        userBubble: {
          alignSelf: "flex-end",
          backgroundColor: tokens.pillPrimaryBg,
          borderColor: tokens.pillPrimaryBorder,
          maxWidth: "88%",
        },
      }),
    [tokens],
  );

  return (
    <View style={{ gap: 16 }}>
      <InlineRow>
        <Heading>Conversation</Heading>
        {streamingText ? <Pill tone="primary">{realtime.status}</Pill> : null}
      </InlineRow>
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
            ? "The live stream is offline. Reopen the transcript or refresh if the latest assistant turn feels stale."
            : "The socket dropped. Flaude is reconnecting while the durable transcript stays authoritative."}
        </NoticeCard>
      ) : null}
      {!messages.length && !streamingText ? <Muted>No messages yet. Send the first prompt from the phone.</Muted> : null}
      {messages.length > visibleMessages.length ? (
        <Muted>{messages.length - visibleMessages.length} earlier messages are collapsed to keep the composer close.</Muted>
      ) : null}
      {visibleMessages.map((message) => (
        <View key={message.id} style={[styles.messageBubble, message.role === "assistant" ? styles.assistantBubble : styles.userBubble]}>
          <Text style={styles.messageRole}>{message.role === "assistant" ? "Assistant" : "You"}</Text>
          {message.role === "assistant" ? (
            <AssistantMessageContent content={message.content} />
          ) : (
            <Text style={styles.messageText}>{message.content}</Text>
          )}
        </View>
      ))}
      {streamingText ? (
        <View style={[styles.messageBubble, styles.assistantBubble]}>
          <Text style={styles.messageRole}>Assistant</Text>
          <AssistantMessageContent content={streamingText} streaming />
        </View>
      ) : null}
      {chatSessionId ? (
        <ListRow
          accessory={<Pill tone="neutral">{messages.length + (streamingText ? 1 : 0)} items</Pill>}
          detail="Reconnects reopen the same transcript without depending on local memory."
          title="Durable session"
        />
      ) : null}
      {messages.length > 6 ? (
        <ActionButton onPress={() => setShowFullTranscript((current) => !current)} tone="secondary">
          {showFullTranscript ? "Show recent messages" : `Show all ${messages.length} messages`}
        </ActionButton>
      ) : null}
    </View>
  );
}

function AssistantMessageContent({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  const { tokens } = useThemeStyles();
  const blocks = useMemo(() => buildTranscriptBlocks(content), [content]);
  const fileReferences = useMemo(() => extractFileReferences(content), [content]);
  const sectionTitles = useMemo(
    () =>
      Array.from(
        new Set(
          blocks
            .map((block) => ("title" in block ? block.title : null))
            .filter((value): value is string => Boolean(value)),
        ),
      ).slice(0, 3),
    [blocks],
  );

  return (
    <View style={{ gap: 10 }}>
      {sectionTitles.length || fileReferences.length ? (
        <InlineRow>
          {sectionTitles.map((title) => (
            <Pill key={title} tone="primary">
              {title}
            </Pill>
          ))}
          {fileReferences.map((reference) => (
            <Pill key={reference} tone="neutral">
              {reference}
            </Pill>
          ))}
        </InlineRow>
      ) : null}

      {blocks.map((block, index) => {
        if (block.kind === "code") {
          return (
            <View
              key={`code:${index}`}
              style={{
                backgroundColor: tokens.terminalBackground,
                borderColor: tokens.terminalBorder,
                borderRadius: 12,
                borderWidth: 1,
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              {block.language ? <Muted mono>{block.language}</Muted> : null}
              <Text
                style={{
                  color: tokens.terminalText,
                  fontFamily: tokens.fontMono,
                  fontSize: 13,
                  lineHeight: 19,
                }}
              >
                {block.code}
              </Text>
            </View>
          );
        }

        return (
          <View key={`${block.kind}:${index}`} style={{ gap: 6 }}>
            {block.title ? (
              <Text
                style={{
                  color: tokens.text,
                  fontFamily: tokens.fontStrong,
                  fontSize: 13,
                  fontWeight: "700",
                }}
              >
                {block.title}
              </Text>
            ) : null}
            {block.kind === "paragraph" ? (
              <Text
                style={{
                  color: tokens.text,
                  fontFamily: tokens.fontProse,
                  fontSize: 15,
                  lineHeight: 22,
                }}
              >
                {block.text}
              </Text>
            ) : (
              <View style={{ gap: 6 }}>
                {block.items.map((item, itemIndex) => (
                  <View key={`${block.kind}:${index}:${itemIndex}`} style={{ flexDirection: "row", gap: 8 }}>
                    <Text
                      style={{
                        color: tokens.textMuted,
                        fontFamily: tokens.fontStrong,
                        fontSize: 13,
                        lineHeight: 21,
                      }}
                    >
                      {block.kind === "numbered_list" ? `${itemIndex + 1}.` : "•"}
                    </Text>
                    <Text
                      style={{
                        color: tokens.text,
                        flex: 1,
                        fontFamily: tokens.fontProse,
                        fontSize: 15,
                        lineHeight: 22,
                      }}
                    >
                      {item}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}

      {streaming ? <Muted>Streaming into the durable transcript…</Muted> : null}
    </View>
  );
}

function ComposerControlChip({
  icon,
  onPress,
  text,
}: {
  icon: ComponentProps<typeof Feather>["name"];
  onPress: () => void;
  text: string;
}) {
  const { tokens } = useThemeStyles();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: pressed ? 0.78 : 1,
      })}
    >
      <View
        style={{
          alignItems: "center",
          backgroundColor: tokens.cardSubtle,
          borderColor: tokens.border,
          borderRadius: 999,
          borderWidth: 1,
          flexDirection: "row",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 7,
        }}
      >
        <Feather color={tokens.textMuted} name={icon} size={13} />
        <Text
          numberOfLines={1}
          style={{
            color: tokens.text,
            fontFamily: tokens.fontStrong,
            fontSize: 12,
            fontWeight: "600",
          }}
        >
          {text}
        </Text>
        <Feather color={tokens.textMuted} name="chevron-down" size={12} />
      </View>
    </Pressable>
  );
}
