import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import {
  ActionButton,
  BottomDock,
  Card,
  Divider,
  Field,
  Heading,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  NoticeCard,
  Pill,
  ProgressBar,
  SectionTitle,
  TerminalLine,
  TerminalPanel,
  useThemeStyles,
} from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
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
  getProviderCostLabel,
  getProviderCredentialSourceLabel,
  getProviderPickerLabel,
  getProviderRequestPathLabel,
  getProviderRolloutLabel,
  getProviderStatusTone,
  getRuntimeModeLabel,
} from "../../src/lib/provider-readiness";
import { getActiveJobRefetchInterval, getJobsListRefetchInterval, shouldFetchDetailedChatUsage } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

const defaultChatDraft = "Design a safe mobile-first coding flow for this workspace.";
const draftPersistDelayMs = 350;

type ChatPanel = "conversation" | "terminal";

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
  const params = useLocalSearchParams<{ chatSessionId?: string; jobId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("chat");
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
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<ChatPanel>("conversation");
  const [draftRestored, setDraftRestored] = useState(false);
  const [sending, setSending] = useState(false);
  const [showProviderChoices, setShowProviderChoices] = useState(false);
  const [showAllTerminalLines, setShowAllTerminalLines] = useState(false);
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
      setChatSessionId(params.chatSessionId);
      return;
    }

    const firstChat = overviewQuery.data?.chatSessions[0]?.id ?? null;
    if (!chatSessionId && firstChat) {
      setChatSessionId(firstChat);
    }
  }, [chatSessionId, overviewQuery.data?.chatSessions, params.chatSessionId]);

  useEffect(() => {
    if (typeof params.jobId === "string" && params.jobId) {
      setSelectedJobId(params.jobId);
      setActivePanel("terminal");
    }
  }, [params.jobId]);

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
    void draftStore.readChatDraft(workspaceId).then((storedDraft) => {
      if (cancelled) {
        return;
      }
      setDraft(storedDraft?.text?.trim() ? storedDraft.text : defaultChatDraft);
      if (storedDraft?.selectedProviderModel) {
        setSelectedProviderModel(storedDraft.selectedProviderModel);
      }
      setDraftRestored(true);
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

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
    if (nextJobId) {
      setSelectedJobId(nextJobId);
    }
  }, [jobsQuery.data?.jobs, selectedJobId]);

  useEffect(() => {
    if (!workspaceId || !draftRestored) {
      return;
    }

    const timeout = setTimeout(() => {
      void draftStore.saveChatDraft(workspaceId, {
        selectedProviderModel,
        text: draft,
      });
    }, draftPersistDelayMs);

    return () => {
      clearTimeout(timeout);
    };
  }, [draft, draftRestored, selectedProviderModel, workspaceId]);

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
    !providersQuery.isLoading &&
    !providersQuery.isError &&
    Boolean(selectedCatalogEntry?.readiness.available);
  const budgetRemainingCents =
    usageQuery.data?.thresholds.budgetRemainingCents ??
    ((overviewQuery.data?.usageSummary?.dailyBudgetCents ?? 0) - (overviewQuery.data?.usageSummary?.estimatedCostCents ?? 0));
  const tokensRemaining =
    usageQuery.data?.thresholds.tokensRemaining ??
    ((overviewQuery.data?.usageSummary?.dailyTokenLimit ?? 0) - (overviewQuery.data?.usageSummary?.estimatedTokens ?? 0));
  const pendingSpendCents = usageQuery.data?.reconciliation.pendingEstimatedCostCents ?? 0;
  const pendingTokens = usageQuery.data?.reconciliation.pendingEstimatedTokens ?? 0;
  const selectedProviderSummary = selectedCatalogEntry
    ? `${getProviderCredentialSourceLabel(selectedCatalogEntry.credentialSource)} · ${getProviderRequestPathLabel(selectedCatalogEntry.readiness.requestPath)}`
    : "Choose a provider before you send the first turn.";
  const watchedJob =
    activeJobQuery.data?.job ??
    jobsQuery.data?.jobs.find((job) => job.id === selectedJobId) ??
    jobsQuery.data?.jobs[0] ??
    null;
  const watchedProject = watchedJob?.projectId
    ? overviewQuery.data?.projects.find((project) => project.id === watchedJob.projectId) ?? null
    : null;
  const liveJobs = (jobsQuery.data?.jobs ?? []).filter((job) => !isTerminalJobStatus(job.status));
  const recentJobs = jobsQuery.data?.jobs ?? [];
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

  async function ensureChatSession() {
    if (chatSessionId || !workspaceId || !selectedCatalogEntry) {
      return chatSessionId;
    }
    const created = await api.createChatSession(workspaceId, {
      modelId: selectedCatalogEntry.modelId,
      projectId: watchedProject?.id ?? overviewQuery.data?.projects[0]?.id ?? null,
      providerId: selectedCatalogEntry.providerId,
      title: "Mobile workspace chat",
    });
    setChatSessionId(created.chatSession.id);
    return created.chatSession.id;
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
          selectedProviderModel,
          text: "",
        });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chatSession", ensuredChatSessionId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 16, padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <SectionTitle
            eyebrow="Chat"
            title="Command center"
            detail="Talk to Flaude in natural language, keep provider truth visible, and watch terminal output without leaving the main mobile flow."
          />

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

          <Card variant="subtle">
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

            <View style={{ gap: 6 }}>
              <Heading>Model lane</Heading>
              <Muted>
                {selectedCatalogEntry
                  ? getProviderActionLabel(selectedCatalogEntry.readiness)
                  : "Pick the model you want before you send the first turn."}
              </Muted>
            </View>

            <ListRow
              accessory={
                <Pill tone={showProviderChoices ? "warning" : "primary"}>
                  {showProviderChoices ? "hide" : "switch"}
                </Pill>
              }
              detail={selectedProviderSummary}
              leading={
                selectedCatalogEntry ? (
                  <InlineRow>
                    <Pill tone={selectedCatalogEntry.readiness.rolloutEnabled ? "success" : "neutral"}>
                      {getProviderRolloutLabel(selectedCatalogEntry.readiness)}
                    </Pill>
                    <Pill tone={getProviderAvailabilityTone(selectedCatalogEntry.readiness)}>
                      {getProviderAvailabilityLabel(selectedCatalogEntry.readiness)}
                    </Pill>
                  </InlineRow>
                ) : undefined
              }
              onPress={() => setShowProviderChoices((current) => !current)}
              title={selectedCatalogEntry ? selectedCatalogEntry.label : "Choose a model"}
            />
            {showProviderChoices
              ? sortedModels.map((provider) => (
                  <ListRow
                    key={provider.modelId}
                    accessory={
                      <Pill
                        tone={
                          selectedProviderModel === `${provider.providerId}::${provider.modelId}`
                            ? provider.readiness.available
                              ? "primary"
                              : "danger"
                            : getProviderStatusTone(provider.status)
                        }
                      >
                        {selectedProviderModel === `${provider.providerId}::${provider.modelId}` ? "selected" : provider.status}
                      </Pill>
                    }
                    detail={`${getProviderCredentialSourceLabel(provider.credentialSource)} · ${getProviderRolloutLabel(provider.readiness)} · ${getProviderCostLabel(provider.costTier)}`}
                    onPress={() => {
                      setSelectedProviderModel(`${provider.providerId}::${provider.modelId}`);
                      setShowProviderChoices(false);
                    }}
                    title={getProviderPickerLabel(provider)}
                  />
                ))
              : null}
            <MetricGrid>
              <MetricCard
                detail={`${formatCompactNumber(Math.max(tokensRemaining, 0))} tokens left`}
                label="Budget left"
                tone="primary"
                value={formatMoney(Math.max(budgetRemainingCents, 0))}
              />
              <MetricCard
                detail={selectedCatalogEntry ? getProviderCostLabel(selectedCatalogEntry.costTier) : "Pick a model first"}
                label="Request path"
                tone={selectedCatalogEntry ? getProviderAvailabilityTone(selectedCatalogEntry.readiness) : "neutral"}
                value={selectedCatalogEntry ? getProviderRequestPathLabel(selectedCatalogEntry.readiness.requestPath) : "pending"}
              />
              <MetricCard
                detail={
                  shouldFetchUsageDetail && pendingTokens > 0
                    ? `${formatCompactNumber(pendingTokens)} tokens still settling`
                    : "Ledger is quiet right now"
                }
                label="Pending"
                tone={shouldFetchUsageDetail && pendingSpendCents > 0 ? "warning" : "success"}
                value={shouldFetchUsageDetail && pendingSpendCents > 0 ? formatMoney(pendingSpendCents) : "clear"}
              />
              <MetricCard
                detail={watchedProject ? `${watchedProject.name} · ${watchedProject.type}` : "Latest run output appears here once work starts."}
                label="Terminal"
                tone={watchedJobStatusTone}
                value={watchedJob ? watchedJobStatusLabel : "idle"}
              />
            </MetricGrid>
          </Card>

          <Card compact variant="subtle">
            <Heading>Open a lane</Heading>
            <Muted>Chat remains the source of intent. Terminal is here for visibility, not direct input.</Muted>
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
                  detail={watchedProject ? `${watchedProject.name} · ${watchedProject.previewUrl ? "preview ready" : "no preview yet"}` : getExecutionRuntimeDescription(health)}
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
                    onPress={() => setSelectedJobId(job.id)}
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
                <Muted>Terminal output stays visible for confidence and debugging. Direct typing is disabled so the conversation remains the only control surface.</Muted>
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
              </Card>
            </>
          ) : null}
        </ScrollView>

        <BottomDock>
          <InlineRow>
            {selectedCatalogEntry ? (
              <Pill tone={selectedCatalogEntry.readiness.available ? "primary" : "danger"}>{selectedCatalogEntry.label}</Pill>
            ) : null}
            {selectedJobId ? <Pill tone="neutral">terminal read-only</Pill> : null}
            {!draftRestored ? <Muted>Restoring draft...</Muted> : null}
            {selectedCatalogEntry && !selectedCatalogEntry.readiness.available ? (
              <Muted>{getProviderActionLabel(selectedCatalogEntry.readiness)}</Muted>
            ) : null}
          </InlineRow>
          <View style={{ alignItems: "flex-end", flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field multiline onChangeText={setDraft} placeholder="Tell Flaude what to inspect, code, or run in natural language..." value={draft} />
            </View>
            <ActionButton disabled={!canSubmit} onPress={() => void submit()} size="compact">
              {sending ? "..." : "Send"}
            </ActionButton>
          </View>
        </BottomDock>
      </KeyboardAvoidingView>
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
          <Text style={styles.messageText}>{message.content}</Text>
        </View>
      ))}
      {streamingText ? (
        <View style={[styles.messageBubble, styles.assistantBubble]}>
          <Text style={styles.messageRole}>Assistant</Text>
          <Text style={styles.messageText}>{streamingText}</Text>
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
