import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "react-native";
import { Card, Field, InlineRow, Pill, Screen, SectionTitle, ActionButton, Muted } from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useSessionStore } from "../../src/state/session";

export default function ChatScreen() {
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const overviewQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
  });
  const providersQuery = useQuery({
    queryFn: () => api.fetchProviderCatalog(),
    queryKey: ["providerCatalog"],
  });

  const [draft, setDraft] = useState("Design a safe mobile-first coding flow for this workspace.");
  const [selectedProviderModel, setSelectedProviderModel] = useState<string | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const chatSessionQuery = useQuery({
    enabled: Boolean(chatSessionId),
    queryFn: () => api.fetchChatSession(chatSessionId!),
    queryKey: ["chatSession", chatSessionId],
  });
  const realtime = useRealtimeSubscription("chat_session", chatSessionId);

  useEffect(() => {
    const firstChat = overviewQuery.data?.chatSessions[0]?.id ?? null;
    if (!chatSessionId && firstChat) {
      setChatSessionId(firstChat);
    }
  }, [chatSessionId, overviewQuery.data?.chatSessions]);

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

  async function ensureChatSession() {
    if (chatSessionId || !workspaceId) {
      return chatSessionId;
    }
    const created = await api.createChatSession(workspaceId, {
      modelId: selectedModel.modelId,
      projectId: overviewQuery.data?.projects[0]?.id ?? null,
      providerId: selectedModel.providerId,
      title: "Mobile workspace chat",
    });
    setChatSessionId(created.chatSession.id);
    return created.chatSession.id;
  }

  async function submit() {
    const ensuredChatSessionId = await ensureChatSession();
    if (!ensuredChatSessionId) {
      return;
    }
    setStreamingText("");
    await api.sendChatMessage(ensuredChatSessionId, draft, createNonce("chat"));
    setDraft("");
    void queryClient.invalidateQueries({ queryKey: ["chatSession", ensuredChatSessionId] });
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
          {availableModels.map((provider) => (
            <ActionButton
              key={provider.modelId}
              onPress={() => setSelectedProviderModel(`${provider.providerId}::${provider.modelId}`)}
              tone={selectedProviderModel === `${provider.providerId}::${provider.modelId}` ? "primary" : "secondary"}
            >
              {provider.providerId}: {provider.status === "disabled" ? "disabled" : provider.label}
            </ActionButton>
          ))}
        </InlineRow>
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
        <ActionButton onPress={() => void submit()}>Send chat turn</ActionButton>
      </Card>
    </Screen>
  );
}
