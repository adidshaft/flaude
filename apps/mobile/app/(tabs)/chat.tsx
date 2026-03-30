import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import {
  ActionButton,
  Card,
  Field,
  Heading,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
import { formatCompactNumber, formatMoney } from "../../src/lib/dashboard";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderAvailabilityTone,
  getProviderCostLabel,
  getProviderCredentialSourceLabel,
  getProviderPickerLabel,
  getProviderRequestPathLabel,
  getProviderStatusTone,
  getRuntimeModeLabel,
} from "../../src/lib/provider-readiness";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { fontFamilies } from "../../src/theme/typography";
import { useSessionStore } from "../../src/state/session";

export default function ChatScreen() {
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ chatSessionId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const overviewQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 45_000,
  });
  const providersQuery = useQuery({
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 45_000,
  });
  const usageQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
    refetchInterval: 12_000,
  });

  const [draft, setDraft] = useState("Design a safe mobile-first coding flow for this workspace.");
  const [selectedProviderModel, setSelectedProviderModel] = useState<string | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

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
    if (!selectedProviderModel) {
      const firstEnabled = providersQuery.data?.providers.find((provider) => provider.status !== "disabled");
      if (firstEnabled) {
        setSelectedProviderModel(`${firstEnabled.providerId}::${firstEnabled.modelId}`);
      }
    }
  }, [providersQuery.data?.providers, selectedProviderModel]);

  const availableModels = providersQuery.data?.providers ?? [];
  const selectedModel = useMemo(() => {
    const [providerId, modelId] = (selectedProviderModel ?? "mock::mock/ship-fast").split("::");
    return { modelId, providerId };
  }, [selectedProviderModel]);
  const selectedCatalogEntry =
    availableModels.find(
      (provider) => provider.providerId === selectedModel.providerId && provider.modelId === selectedModel.modelId,
    ) ?? null;
  const canSubmit =
    Boolean(draft.trim()) &&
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chatSession", ensuredChatSessionId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="Chat"
        title="Model-aware mobile composer"
        detail="Pick the provider intentionally, keep budget context visible, and let the durable chat session survive app suspension."
      />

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
        </InlineRow>
        <Heading level={1}>{selectedCatalogEntry?.label ?? "Choose a provider and model"}</Heading>
        <Muted>
          {selectedCatalogEntry
            ? `${getProviderCredentialSourceLabel(selectedCatalogEntry.credentialSource)} · ${getProviderCostLabel(selectedCatalogEntry.costTier)} · ${getProviderRequestPathLabel(selectedCatalogEntry.readiness.requestPath)}`
            : "Select a ready provider before you send the first turn."}
        </Muted>
        <InlineRow>
          {availableModels.map((provider) => (
            <ActionButton
              key={provider.modelId}
              onPress={() => setSelectedProviderModel(`${provider.providerId}::${provider.modelId}`)}
              size="compact"
              tone={
                selectedProviderModel === `${provider.providerId}::${provider.modelId}`
                  ? provider.readiness.available
                    ? "primary"
                    : "danger"
                  : "secondary"
              }
            >
              {getProviderPickerLabel(provider)}
            </ActionButton>
          ))}
        </InlineRow>
        {selectedCatalogEntry ? <Muted>{getProviderActionLabel(selectedCatalogEntry.readiness)}</Muted> : null}
        {providersQuery.isError ? <Muted>Provider readiness could not be refreshed. Retry from controls before sending.</Muted> : null}
        <MetricGrid>
          <MetricCard
            detail={usageQuery.isLoading ? "Refreshing workspace spend" : `${formatMoney(Math.max(pendingSpendCents, 0))} still pending`}
            label="Budget left"
            tone={budgetRemainingCents <= 0 ? "danger" : budgetRemainingCents < 500 ? "warning" : "success"}
            value={formatMoney(Math.max(budgetRemainingCents, 0))}
          />
          <MetricCard
            detail={pendingTokens > 0 ? `${formatCompactNumber(pendingTokens)} pending tokens` : "Includes current estimates"}
            label="Tokens left"
            tone={tokensRemaining <= 0 ? "danger" : tokensRemaining < 20_000 ? "warning" : "success"}
            value={formatCompactNumber(Math.max(tokensRemaining, 0))}
          />
        </MetricGrid>
      </Card>

      <ChatTranscript chatSessionId={chatSessionId} />

      <Card>
        <Heading>Send a turn</Heading>
        <Field multiline onChangeText={setDraft} value={draft} />
        {!selectedCatalogEntry ? <Muted>Select a provider before sending.</Muted> : null}
        {selectedCatalogEntry && !selectedCatalogEntry.readiness.available ? (
          <Muted>{getProviderActionLabel(selectedCatalogEntry.readiness)}</Muted>
        ) : null}
        <ActionButton disabled={!canSubmit} onPress={() => void submit()}>
          {sending ? "Sending..." : "Send chat turn"}
        </ActionButton>
      </Card>
    </Screen>
  );
}

function ChatTranscript({ chatSessionId }: { chatSessionId: string | null }) {
  const queryClient = useQueryClient();
  const [streamingText, setStreamingText] = useState("");
  const chatSessionQuery = useQuery({
    enabled: Boolean(chatSessionId),
    queryFn: () => api.fetchChatSession(chatSessionId!),
    queryKey: ["chatSession", chatSessionId],
  });
  const realtime = useRealtimeSubscription("chat_session", chatSessionId);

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

  const messages = chatSessionQuery.data?.messages ?? [];

  return (
    <Card>
      <InlineRow>
        <Heading>Conversation</Heading>
        {streamingText ? <Pill tone="primary">{realtime.status}</Pill> : null}
      </InlineRow>
      {!messages.length && !streamingText ? <Muted>No messages yet. Send the first prompt from the phone.</Muted> : null}
      {messages.map((message) => (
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
          detail="Durable session state lets the phone reconnect without depending on local memory."
          title={`Session ${chatSessionId}`}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  messageBubble: {
    borderRadius: 16,
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#f4e2d7",
    maxWidth: "92%",
  },
  assistantBubble: {
    alignSelf: "stretch",
    backgroundColor: "#f2ebe4",
  },
  messageRole: {
    color: "#8b5a3c",
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    textTransform: "uppercase",
  },
  messageText: {
    color: "#1f1a17",
    fontFamily: fontFamilies.body,
    fontSize: 15,
    lineHeight: 21,
  },
});
