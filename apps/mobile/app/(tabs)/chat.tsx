import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import {
  ActionButton,
  Card,
  Field,
  InlineRow,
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
import { useSessionStore } from "../../src/state/session";

export default function ChatScreen() {
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ chatSessionId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const overviewQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
  });
  const providersQuery = useQuery({
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
  });
  const usageQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
    refetchInterval: 10_000,
  });

  const [draft, setDraft] = useState("Design a safe mobile-first coding flow for this workspace.");
  const [selectedProviderModel, setSelectedProviderModel] = useState<string | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const chatSessionQuery = useQuery({
    enabled: Boolean(chatSessionId),
    queryFn: () => api.fetchChatSession(chatSessionId!),
    queryKey: ["chatSession", chatSessionId],
  });
  const realtime = useRealtimeSubscription("chat_session", chatSessionId);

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

  useEffect(() => {
    const latest = realtime.latest;
    if (!latest) {
      return;
    }
    if (latest.eventType === "chat.delta") {
      setStreamingText((current) => `${current}${String(latest.payload.delta ?? "")}`);
    }
    if (latest.eventType === "chat.completed") {
      void queryClient.invalidateQueries({ queryKey: ["chatSession", chatSessionId] });
      setStreamingText("");
    }
  }, [chatSessionId, queryClient, realtime.latest]);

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
      setStreamingText("");
      await api.sendChatMessage(ensuredChatSessionId, draft, createNonce("chat"));
      setDraft("");
      void queryClient.invalidateQueries({ queryKey: ["chatSession", ensuredChatSessionId] });
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="Chat"
        title="Model-aware mobile composer"
        detail="Pick a provider intentionally, send a durable turn, and let the backend stream the answer back into the same session."
      />

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Provider / model</Text>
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
          {selectedCatalogEntry ? (
            <Pill tone={getProviderStatusTone(selectedCatalogEntry.status)}>
              {getProviderRequestPathLabel(selectedCatalogEntry.readiness.requestPath)}
            </Pill>
          ) : null}
        </InlineRow>
        <InlineRow>
          {availableModels.map((provider) => (
            <ActionButton
              key={provider.modelId}
              onPress={() => setSelectedProviderModel(`${provider.providerId}::${provider.modelId}`)}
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
        {selectedCatalogEntry ? (
          <>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{selectedCatalogEntry.label}</Text>
            <Muted>{getProviderActionLabel(selectedCatalogEntry.readiness)}</Muted>
            <Muted>
              {getProviderCredentialSourceLabel(selectedCatalogEntry.credentialSource)} · {getProviderCostLabel(selectedCatalogEntry.costTier)} ·{" "}
              {formatCompactNumber(selectedCatalogEntry.capabilities.maxInputTokens)} input tokens max
            </Muted>
          </>
        ) : null}
        {providersQuery.isError ? <Muted>Provider readiness could not be refreshed. Retry from the controls screen before sending.</Muted> : null}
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
          <MetricCard
            detail={selectedCatalogEntry ? selectedCatalogEntry.providerId : "Select a provider"}
            label="Cost posture"
            tone={
              selectedCatalogEntry?.costTier === "high"
                ? "warning"
                : selectedCatalogEntry?.costTier === "medium"
                  ? "primary"
                  : "success"
            }
            value={selectedCatalogEntry ? getProviderCostLabel(selectedCatalogEntry.costTier) : "Waiting"}
          />
        </MetricGrid>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Conversation</Text>
        {(chatSessionQuery.data?.messages ?? []).map((message) => (
          <Muted key={message.id}>
            {message.role}: {message.content}
          </Muted>
        ))}
        {streamingText ? (
          <>
            <Pill>{realtime.status}</Pill>
            <Muted>assistant: {streamingText}</Muted>
          </>
        ) : null}
        {!chatSessionQuery.data?.messages.length && !streamingText ? (
          <Muted>No messages yet. Send the first prompt from the phone.</Muted>
        ) : null}
      </Card>

      <Card>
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
