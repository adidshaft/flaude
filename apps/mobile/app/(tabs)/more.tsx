import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Text } from "react-native";
import { Card, Field, Label, Screen, SectionTitle, ActionButton, Muted } from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { useSessionStore } from "../../src/state/session";

export default function MoreScreen() {
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const clearSession = useSessionStore((state) => state.clearSession);
  const notificationRegistration = useSessionStore((state) => state.notificationRegistration);
  const setCurrentWorkspaceId = useSessionStore((state) => state.setCurrentWorkspaceId);
  const setNotificationRegistration = useSessionStore((state) => state.setNotificationRegistration);
  const setUser = useSessionStore((state) => state.setUser);
  const meQuery = useQuery({
    queryFn: () => api.fetchMe(),
    queryKey: ["me"],
  });
  const notificationDevicesQuery = useQuery({
    enabled: Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
  });
  const providerKeysQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchProviderKeys(workspaceId!),
    queryKey: ["providerKeys", workspaceId],
  });
  const riskEventsQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchRiskEvents(workspaceId!),
    queryKey: ["riskEvents", workspaceId],
  });

  const [stepUpPassword, setStepUpPassword] = useState("mobile-first");
  const [providerLabel, setProviderLabel] = useState("Workspace OpenAI Key");
  const [providerId, setProviderId] = useState("openai");
  const [providerSecret, setProviderSecret] = useState("");

  async function performStepUp() {
    await api.stepUp(stepUpPassword);
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  }

  async function saveProviderKey() {
    if (!workspaceId) {
      return;
    }
    await api.saveProviderKey(workspaceId, {
      label: providerLabel,
      providerId,
      secret: providerSecret,
    });
    setProviderSecret("");
    await queryClient.invalidateQueries({ queryKey: ["providerKeys", workspaceId] });
  }

  async function signOut() {
    await api.revokeCurrentNotificationDevice().catch(() => undefined);
    await clearSession();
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

  async function disconnectCurrentDevice() {
    await api.revokeCurrentNotificationDevice();
    setNotificationRegistration({
      message: "Notification registration for this device was removed.",
      status: "idle",
      tokenHint: null,
    });
    await queryClient.invalidateQueries({ queryKey: ["notificationDevices"] });
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="More"
        title="Keys, operator view, and device state"
        detail="Sensitive actions stay here behind step-up auth instead of hiding inside generic menus."
      />

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Step-up auth</Text>
        <Label>Password</Label>
        <Field onChangeText={setStepUpPassword} secureTextEntry value={stepUpPassword} />
        <ActionButton onPress={() => void performStepUp()}>Refresh step-up window</ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Provider keys</Text>
        <Label>Label</Label>
        <Field onChangeText={setProviderLabel} value={providerLabel} />
        <Label>Provider ID</Label>
        <Field autoCapitalize="none" onChangeText={setProviderId} value={providerId} />
        <Label>Secret</Label>
        <Field autoCapitalize="none" onChangeText={setProviderSecret} secureTextEntry value={providerSecret} />
        <ActionButton onPress={() => void saveProviderKey()}>Save provider key</ActionButton>
        {providerKeysQuery.data?.providerKeys.map((key) => (
          <Muted key={key.id}>
            {key.providerId} · {key.label} · {key.secretHint}
          </Muted>
        ))}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Notification device</Text>
        <Muted>
          {notificationRegistration.status} {notificationRegistration.tokenHint ? `· ${notificationRegistration.tokenHint}` : ""}
        </Muted>
        {notificationRegistration.message ? <Muted>{notificationRegistration.message}</Muted> : null}
        {notificationDevicesQuery.data?.devices.map((device) => (
          <Muted key={device.id}>
            {device.platform} · {device.pushTokenHint} · {device.workspaceId ?? "no workspace"}
          </Muted>
        ))}
        {!notificationDevicesQuery.data?.devices.length ? (
          <Muted>No registered notification devices yet.</Muted>
        ) : null}
        <ActionButton onPress={() => void queryClient.invalidateQueries({ queryKey: ["notificationDevices"] })} tone="secondary">
          Refresh devices
        </ActionButton>
        <ActionButton onPress={() => void disconnectCurrentDevice()} tone="secondary">
          Disconnect this device
        </ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Risk events</Text>
        {riskEventsQuery.data?.riskEvents.map((event) => (
          <Muted key={event.id}>
            {event.severity} · {event.action} · {event.reason}
          </Muted>
        ))}
        {!riskEventsQuery.data?.riskEvents.length ? <Muted>No risk events recorded yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Account</Text>
        <Muted>{meQuery.data?.user.email}</Muted>
        <ActionButton onPress={() => void signOut()} tone="danger">
          Sign out
        </ActionButton>
      </Card>
    </Screen>
  );
}
