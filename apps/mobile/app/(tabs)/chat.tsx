import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import {
  ActionButton,
  BottomDock,
  Card,
  Field,
  Heading,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  NoticeCard,
  Pill,
  SectionTitle,
  useThemeStyles,
} from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
import { formatCompactNumber, formatMoney } from "../../src/lib/dashboard";
import { draftStore } from "../../src/lib/drafts";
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
import { shouldFetchDetailedChatUsage } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

const defaultChatDraft = "Design a safe mobile-first coding flow for this workspace.";
const draftPersistDelayMs = 350;

export default function ChatScreen() {
  const queryClient = useQueryClient();
  const { tokens } = useThemeStyles();
  const params = useLocalSearchParams<{ chatSessionId?: string }>();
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

  const [draft, setDraft] = useState(defaultChatDraft);
  const [selectedProviderModel, setSelectedProviderModel] = useState<string | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [sending, setSending] = useState(false);
  const [showProviderChoices, setShowProviderChoices] = useState(false);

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

  async function ensureChatSession() {
    if (chatSessionId || !workspaceId || !selectedCatalogEntry) {
      return chatSessionId;
    }
    const created = await api.createChatSession(workspaceId, {
      modelId: selectedCatalogEntry.modelId,
      projectId: overviewQuery.data?.projects[0]?.id ?? null,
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
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.background }}>
      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
          <SectionTitle
            eyebrow="Workspace"
            title="Chat"
            detail="A mobile-safe chat lane with durable sessions, explicit provider posture, and a composer that stays close."
          />

          {!workspaceId ? (
            <NoticeCard title="Workspace unavailable" tone="warning">
              Pick a workspace before opening a durable chat lane.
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
                <Pill tone={getProviderAvailabilityTone(selectedCatalogEntry!.readiness)}>
                  {getProviderAvailabilityLabel(selectedCatalogEntry!.readiness)}
                </Pill>
              ) : null}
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
              title={
                selectedCatalogEntry
                  ? selectedCatalogEntry.label
                  : "Choose a model"
              }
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
                        {selectedProviderModel === `${provider.providerId}::${provider.modelId}`
                          ? "selected"
                          : provider.status}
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
            </MetricGrid>
          </Card>

          <Card>
            <ChatTranscript chatSessionId={chatSessionId} screenActive={screenActive} />
          </Card>
        </ScrollView>
        <BottomDock>
          <InlineRow>
            {selectedCatalogEntry ? (
              <Pill tone={selectedCatalogEntry!.readiness.available ? "primary" : "danger"}>
                {selectedCatalogEntry.label}
              </Pill>
            ) : null}
            {!draftRestored ? <Muted>Restoring draft...</Muted> : null}
            {selectedCatalogEntry && !selectedCatalogEntry!.readiness.available ? (
              <Muted>{getProviderActionLabel(selectedCatalogEntry!.readiness)}</Muted>
            ) : null}
          </InlineRow>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field multiline onChangeText={setDraft} value={draft} placeholder="Ask Flaude to inspect, code, or run something..." />
            </View>
            <ActionButton size="compact" disabled={!canSubmit} onPress={() => void submit()}>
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

  const styles = useMemo(() => StyleSheet.create({
    messageBubble: {
      borderColor: tokens.border,
      borderWidth: 1,
      borderRadius: 16,
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    userBubble: {
      alignSelf: "flex-end",
      backgroundColor: tokens.pillPrimaryBg,
      borderColor: tokens.pillPrimaryBorder,
      maxWidth: "88%",
    },
    assistantBubble: {
      alignSelf: "flex-start",
      backgroundColor: tokens.cardSubtle,
      maxWidth: "96%",
    },
    messageRole: {
      color: tokens.textMuted,
      fontWeight: "600",
      fontFamily: tokens.fontStrong,
      fontSize: 12,
      textTransform: "uppercase",
    },
    messageText: {
      color: tokens.text,
      fontWeight: "400",
      fontFamily: tokens.fontProse,
      fontSize: 15,
      lineHeight: 22,
    },
  }), [tokens]);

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
