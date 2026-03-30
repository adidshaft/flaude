import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Text } from "react-native";
import {
  ActionButton,
  Card,
  Divider,
  Field,
  InlineRow,
  MetricCard,
  MetricGrid,
  Label,
  Pill,
  Screen,
  SectionTitle,
  Muted,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { formatRelativeTime } from "../../src/lib/dashboard";
import { useSessionStore } from "../../src/state/session";

function toneForSeverity(severity: string): "danger" | "neutral" | "primary" | "success" | "warning" {
  const normalized = severity.toLowerCase();
  if (normalized.includes("high") || normalized.includes("critical")) {
    return "danger";
  }
  if (normalized.includes("medium") || normalized.includes("warn")) {
    return "warning";
  }
  return "neutral";
}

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
  const fetchProviderKeys = () => {
    if (!workspaceId) {
      throw new Error("Workspace is unavailable.");
    }
    return api.fetchProviderKeys(workspaceId);
  };
  const fetchRiskEvents = () => {
    if (!workspaceId) {
      throw new Error("Workspace is unavailable.");
    }
    return api.fetchRiskEvents(workspaceId);
  };
  const notificationDevicesQuery = useQuery({
    enabled: Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
  });
  const providerKeysQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: fetchProviderKeys,
    queryKey: ["providerKeys", workspaceId],
  });
  const riskEventsQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: fetchRiskEvents,
    queryKey: ["riskEvents", workspaceId],
  });

  const [stepUpPassword, setStepUpPassword] = useState("");
  const [providerLabel, setProviderLabel] = useState("Workspace OpenAI Key");
  const [providerId, setProviderId] = useState("openai");
  const [providerSecret, setProviderSecret] = useState("");
  const [stepUpMessage, setStepUpMessage] = useState<string | null>(null);

  const currentWorkspace = meQuery.data?.workspaces.find((workspace) => workspace.id === workspaceId) ?? null;
  const otherWorkspaces = useMemo(
    () => (meQuery.data?.workspaces ?? []).filter((workspace) => workspace.id !== workspaceId),
    [meQuery.data?.workspaces, workspaceId],
  );
  const providerKeys = providerKeysQuery.data?.providerKeys ?? [];
  const notificationDevices = notificationDevicesQuery.data?.devices ?? [];
  const riskEvents = riskEventsQuery.data?.riskEvents ?? [];

  async function performStepUp() {
    setStepUpMessage(null);
    await api.stepUp(stepUpPassword);
    setStepUpPassword("");
    setStepUpMessage("Sensitive actions are unlocked for a short window.");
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
    setStepUpMessage("Provider key saved into the current workspace.");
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
        title="Controls, keys, and operator posture"
        detail="This surface keeps the sensitive actions together instead of hiding them across unrelated tabs."
      />

      <Card>
        <InlineRow>
          <Pill tone={currentWorkspace?.status === "active" ? "success" : "warning"}>{currentWorkspace?.status ?? "no workspace"}</Pill>
          <Pill tone="primary">{meQuery.data?.user.role ?? "user"}</Pill>
        </InlineRow>
        <Text style={{ color: "#1f1a17", fontSize: 22, fontWeight: "700" }}>{meQuery.data?.user.email ?? "Signed in"}</Text>
        <Muted>Switch workspaces without leaving the phone, then refresh the tabs to load the new control plane context.</Muted>
        <MetricGrid>
          <MetricCard label="Provider keys" tone="primary" value={providerKeys.length} />
          <MetricCard label="Devices" tone={notificationDevices.length > 0 ? "success" : "neutral"} value={notificationDevices.length} />
          <MetricCard label="Risk events" tone={riskEvents.length > 0 ? "warning" : "success"} value={riskEvents.length} />
        </MetricGrid>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Workspace switcher</Text>
        <Muted>Move between workspaces intentionally. Each one carries its own keys, limits, and risk posture.</Muted>
        <Divider />
        {currentWorkspace ? (
          <Card>
            <InlineRow>
              <Pill tone="success">Current</Pill>
              <Pill tone="primary">{currentWorkspace.name}</Pill>
            </InlineRow>
            <Muted>{currentWorkspace.id}</Muted>
          </Card>
        ) : null}
        {otherWorkspaces.map((workspace) => (
          <ActionButton key={workspace.id} onPress={() => setCurrentWorkspaceId(workspace.id)} tone="secondary">
            Switch to {workspace.name}
          </ActionButton>
        ))}
        {!otherWorkspaces.length ? <Muted>No alternate workspaces available.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Sensitive access</Text>
        <Muted>Step-up auth unlocks provider key changes and other expensive actions for a short session window.</Muted>
        <Divider />
        <Field autoCapitalize="none" onChangeText={setStepUpPassword} placeholder="Enter step-up password" secureTextEntry value={stepUpPassword} />
        {stepUpMessage ? <Muted>{stepUpMessage}</Muted> : null}
        <ActionButton onPress={() => void performStepUp()}>Refresh step-up window</ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Provider keys</Text>
        <Muted>Use workspace-scoped keys when the project needs its own billing and provider policy.</Muted>
        <Divider />
        <Label>Label</Label>
        <Field onChangeText={setProviderLabel} value={providerLabel} />
        <Label>Provider ID</Label>
        <Field autoCapitalize="none" onChangeText={setProviderId} value={providerId} />
        <Label>Secret</Label>
        <Field autoCapitalize="none" onChangeText={setProviderSecret} secureTextEntry value={providerSecret} />
        <ActionButton onPress={() => void saveProviderKey()}>Save provider key</ActionButton>
        {providerKeys.map((key) => (
          <Card key={key.id}>
            <InlineRow>
              <Pill tone="primary">{key.providerId}</Pill>
              <Pill tone="neutral">{key.secretHint}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{key.label}</Text>
          </Card>
        ))}
        {!providerKeys.length ? <Muted>No provider keys saved for this workspace.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Notification devices</Text>
        <Muted>Keep the current phone registered so run completions and deep links can reopen in the right place.</Muted>
        <Divider />
        <InlineRow>
          <Pill tone={notificationRegistration.status === "registered" ? "success" : "warning"}>{notificationRegistration.status}</Pill>
          <Pill tone="neutral">{notificationRegistration.tokenHint ?? "no token hint"}</Pill>
        </InlineRow>
        {notificationRegistration.message ? <Muted>{notificationRegistration.message}</Muted> : null}
        {notificationRegistration.updatedAt ? <Muted>Updated {formatRelativeTime(notificationRegistration.updatedAt)}</Muted> : null}
        {notificationDevices.map((device) => (
          <Card key={device.id}>
            <InlineRow>
              <Pill tone="primary">{device.platform}</Pill>
              <Pill tone={device.revokedAt ? "danger" : "success"}>{device.revokedAt ? "revoked" : "active"}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{device.pushTokenHint}</Text>
            <Muted>{device.workspaceId ?? "device not tied to a workspace"}</Muted>
          </Card>
        ))}
        {!notificationDevices.length ? <Muted>No registered notification devices yet.</Muted> : null}
        <ActionButton onPress={() => void queryClient.invalidateQueries({ queryKey: ["notificationDevices"] })} tone="secondary">
          Refresh devices
        </ActionButton>
        <ActionButton onPress={() => void disconnectCurrentDevice()} tone="secondary">
          Disconnect this device
        </ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Risk events</Text>
        <Muted>Look here for abuse controls, quota stops, and policy-triggered actions.</Muted>
        <Divider />
        {riskEvents.map((event) => (
          <Card key={event.id}>
            <InlineRow>
              <Pill tone={toneForSeverity(event.severity)}>{event.severity}</Pill>
              <Pill tone="neutral">{event.action}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{event.reason}</Text>
            <Muted>{formatRelativeTime(event.createdAt)}</Muted>
          </Card>
        ))}
        {!riskEvents.length ? <Muted>No risk events recorded yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Account</Text>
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
