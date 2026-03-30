import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Text } from "react-native";
import {
  ActionButton,
  Card,
  Divider,
  Field,
  Heading,
  InlineRow,
  Label,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { formatCompactNumber, formatMoney, formatRelativeTime } from "../../src/lib/dashboard";
import {
  getArtifactStoreLabel,
  getDatabaseConnectivityDescription,
  getDatabaseConnectivityLabel,
  getExecutionAdapterLabel,
  getExecutionExecutorLabel,
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getExecutionRuntimeDescription,
  getWorkerModeLabel,
} from "../../src/lib/execution-posture";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderAvailabilityTone,
  getProviderCredentialSourceLabel,
  getProviderRequestPathLabel,
  getProviderStatusTone,
  getRuntimeModeLabel,
} from "../../src/lib/provider-readiness";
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

function toneForDeliveryStatus(status: string): "danger" | "neutral" | "primary" | "success" | "warning" {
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
    return "Delivery failed and needs operator review or a retry path.";
  }
  return "Delivery was confirmed by the provider.";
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
  const notificationDevicesQuery = useQuery({
    enabled: Boolean(meQuery.data?.user.id),
    queryFn: () => api.fetchNotificationDevices(),
    queryKey: ["notificationDevices"],
  });
  const notificationDeliveriesQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchNotificationDeliveries(workspaceId!),
    queryKey: ["notificationDeliveries", workspaceId],
    retry: false,
  });
  const providerCatalogQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
      queryKey: ["providerCatalog", workspaceId],
  });
  const healthQuery = useQuery({
    queryFn: () => api.fetchHealth(),
    queryKey: ["health"],
    retry: false,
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
  const adminWorkspaceQuery = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchAdminWorkspace(workspaceId!),
    queryKey: ["adminWorkspace", workspaceId],
    retry: false,
  });

  const [stepUpPassword, setStepUpPassword] = useState("");
  const [providerLabel, setProviderLabel] = useState("Workspace OpenAI Key");
  const [providerId, setProviderId] = useState("openai");
  const [providerSecret, setProviderSecret] = useState("");
  const [workspaceBudgetCents, setWorkspaceBudgetCents] = useState("");
  const [workspaceTokenLimit, setWorkspaceTokenLimit] = useState("");
  const [workspaceStatus, setWorkspaceStatus] = useState<"active" | "suspended">("active");
  const [stepUpMessage, setStepUpMessage] = useState<string | null>(null);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [savingControls, setSavingControls] = useState(false);

  useEffect(() => {
    if (!adminWorkspaceQuery.data?.workspace) {
      return;
    }

    setWorkspaceBudgetCents(String(adminWorkspaceQuery.data.workspace.dailyBudgetCents));
    setWorkspaceTokenLimit(String(adminWorkspaceQuery.data.workspace.dailyTokenLimit));
    setWorkspaceStatus(adminWorkspaceQuery.data.workspace.status);
  }, [adminWorkspaceQuery.data?.workspace]);

  const currentWorkspace = meQuery.data?.workspaces.find((workspace) => workspace.id === workspaceId) ?? null;
  const otherWorkspaces = useMemo(
    () => (meQuery.data?.workspaces ?? []).filter((workspace) => workspace.id !== workspaceId),
    [meQuery.data?.workspaces, workspaceId],
  );
  const providerKeys = providerKeysQuery.data?.providerKeys ?? [];
  const notificationDevices = notificationDevicesQuery.data?.devices ?? [];
  const notificationDeliveries = notificationDeliveriesQuery.data ?? null;
  const workspaceDeliveries = notificationDeliveries?.workspaceDeliveries ?? [];
  const currentDeviceDeliveries = notificationDeliveries?.currentDeviceDeliveries ?? [];
  const providerCatalog = providerCatalogQuery.data?.providers ?? [];
  const health = healthQuery.data ?? null;
  const runtimeMode = providerCatalogQuery.data?.runtimeMode ?? "mock";
  const riskEvents = riskEventsQuery.data?.riskEvents ?? [];
  const adminWorkspace = adminWorkspaceQuery.data ?? null;
  const adminAccessMessage =
    adminWorkspaceQuery.error instanceof Error ? adminWorkspaceQuery.error.message : "Workspace controls load here when admin access is available.";

  async function performStepUp() {
    setStepUpMessage(null);

    try {
      await api.stepUp(stepUpPassword);
      setStepUpPassword("");
      setStepUpMessage("Sensitive actions are unlocked for a short window.");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (error) {
      setStepUpMessage(error instanceof Error ? error.message : "Step-up failed.");
    }
  }

  async function saveProviderKey() {
    if (!workspaceId) {
      return;
    }

    try {
      await api.saveProviderKey(workspaceId, {
        label: providerLabel,
        providerId,
        secret: providerSecret,
      });
      setProviderSecret("");
      setStepUpMessage("Provider key saved into the current workspace.");
      await queryClient.invalidateQueries({ queryKey: ["providerKeys", workspaceId] });
    } catch (error) {
      setStepUpMessage(error instanceof Error ? error.message : "Provider key update failed.");
    }
  }

  async function saveWorkspaceControls() {
    if (!workspaceId || savingControls) {
      return;
    }

    setSavingControls(true);
    setAdminMessage(null);

    try {
      await api.updateWorkspaceControls(workspaceId, {
        dailyBudgetCents: Number(workspaceBudgetCents),
        dailyTokenLimit: Number(workspaceTokenLimit),
        status: workspaceStatus,
      });
      setAdminMessage("Workspace controls updated.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["adminWorkspace", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["usage", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["riskEvents", workspaceId] }),
      ]);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Workspace control update failed.";
      setAdminMessage(message);
    } finally {
      setSavingControls(false);
    }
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
        detail="Sensitive actions, workspace controls, and notification plumbing stay grouped here so the phone can act like a real control surface."
      />

      <Card>
        <InlineRow>
          <Pill tone={currentWorkspace?.status === "active" ? "success" : "warning"}>{currentWorkspace?.status ?? "no workspace"}</Pill>
          <Pill tone="primary">{meQuery.data?.user.role ?? "user"}</Pill>
        </InlineRow>
        <Text style={{ color: "#1f1a17", fontSize: 22, fontWeight: "700" }}>{meQuery.data?.user.email ?? "Signed in"}</Text>
        <Muted>Switch workspaces intentionally. Keys, budgets, risk posture, and device registrations all follow the selected workspace.</Muted>
        <MetricGrid>
          <MetricCard label="Provider keys" tone="primary" value={providerKeys.length} />
          <MetricCard label="Ready providers" tone={providerCatalog.filter((provider) => provider.readiness.available).length > 1 ? "success" : "warning"} value={providerCatalog.filter((provider) => provider.readiness.available).length} />
          <MetricCard label="Devices" tone={notificationDevices.length > 0 ? "success" : "neutral"} value={notificationDevices.length} />
          <MetricCard label="Risk events" tone={riskEvents.length > 0 ? "warning" : "success"} value={riskEvents.length} />
        </MetricGrid>
      </Card>

      <Card compact variant="subtle">
        <Heading>Jump to</Heading>
        <InlineRow>
          <ActionButton onPress={() => router.push("/(tabs)/usage")} tone="secondary">
            Usage
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/inbox")} tone="secondary">
            Inbox
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} tone="secondary">
            Chat
          </ActionButton>
          <ActionButton onPress={() => router.push("/(tabs)/runs")} tone="secondary">
            Runs
          </ActionButton>
        </InlineRow>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Workspace switcher</Text>
        <Muted>Each workspace carries its own spend controls, provider keys, and abuse posture.</Muted>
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
        <Muted>Step-up auth unlocks provider key changes, workspace control edits, and other high-impact actions for a short window.</Muted>
        <Divider />
        <Field autoCapitalize="none" onChangeText={setStepUpPassword} placeholder="Enter step-up password" secureTextEntry value={stepUpPassword} />
        {stepUpMessage ? <Muted>{stepUpMessage}</Muted> : null}
        <ActionButton onPress={() => void performStepUp()}>Refresh step-up window</ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Workspace controls</Text>
        <Muted>{adminWorkspace ? "Budget, token caps, and workspace state come from the admin workspace endpoint." : adminAccessMessage}</Muted>
        <Divider />
        {adminWorkspace ? (
          <>
            <InlineRow>
              <Pill tone={adminWorkspace.workspace.status === "active" ? "success" : "warning"}>{adminWorkspace.workspace.status}</Pill>
              <Pill tone={adminWorkspace.activeJobCount > 0 ? "warning" : "neutral"}>
                {formatCompactNumber(adminWorkspace.activeJobCount)} active jobs
              </Pill>
            </InlineRow>
            <MetricGrid>
              <MetricCard
                detail={`${formatCompactNumber(adminWorkspace.usageSummary?.settledTokens ?? 0)} settled tokens today`}
                label="Daily budget"
                tone={adminWorkspace.workspace.status === "active" ? "primary" : "warning"}
                value={formatMoney(adminWorkspace.workspace.dailyBudgetCents)}
              />
              <MetricCard
                detail={`${formatMoney(adminWorkspace.usageSummary?.settledCostCents ?? 0)} settled cost today`}
                label="Daily tokens"
                tone="neutral"
                value={formatCompactNumber(adminWorkspace.workspace.dailyTokenLimit)}
              />
            </MetricGrid>
            <ProgressBar
              detail={`${formatMoney(adminWorkspace.usageSummary?.settledCostCents ?? 0)} settled so far`}
              label="Budget posture"
              tone={adminWorkspace.workspace.status === "active" ? "primary" : "warning"}
              value={
                adminWorkspace.workspace.dailyBudgetCents > 0
                  ? (adminWorkspace.usageSummary?.settledCostCents ?? 0) / adminWorkspace.workspace.dailyBudgetCents
                  : 0
              }
            />
            <Label>Daily budget (cents)</Label>
            <Field keyboardType="numeric" onChangeText={setWorkspaceBudgetCents} value={workspaceBudgetCents} />
            <Label>Daily token limit</Label>
            <Field keyboardType="numeric" onChangeText={setWorkspaceTokenLimit} value={workspaceTokenLimit} />
            <InlineRow>
              <ActionButton onPress={() => setWorkspaceStatus("active")} tone={workspaceStatus === "active" ? "primary" : "secondary"}>
                Set active
              </ActionButton>
              <ActionButton onPress={() => setWorkspaceStatus("suspended")} tone={workspaceStatus === "suspended" ? "danger" : "secondary"}>
                Set suspended
              </ActionButton>
            </InlineRow>
            {adminMessage ? <Muted>{adminMessage}</Muted> : null}
            <ActionButton disabled={savingControls} onPress={() => void saveWorkspaceControls()}>
              {savingControls ? "Saving..." : "Save workspace controls"}
            </ActionButton>
          </>
        ) : (
          <Muted>Workspace admin controls are unavailable for this account or workspace.</Muted>
        )}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Provider readiness</Text>
        <Muted>Runtime mode, workspace BYOK, and platform-managed credentials all show up here before anyone spends real tokens.</Muted>
        <Divider />
        <InlineRow>
          <Pill tone={runtimeMode === "live" ? "success" : "warning"}>{getRuntimeModeLabel(runtimeMode)}</Pill>
          <Pill tone="neutral">{providerCatalog.filter((provider) => provider.readiness.available).length} ready</Pill>
        </InlineRow>
        {providerCatalog.map((provider) => (
          <Card key={provider.modelId}>
            <InlineRow>
              <Pill tone="primary">{provider.providerId}</Pill>
              <Pill tone={getProviderStatusTone(provider.status)}>{getProviderAvailabilityLabel(provider.readiness)}</Pill>
              <Pill tone={getProviderAvailabilityTone(provider.readiness)}>
                {getProviderRequestPathLabel(provider.readiness.requestPath)}
              </Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{provider.label}</Text>
            <Muted>{getProviderActionLabel(provider.readiness)}</Muted>
            <Muted>
              {getProviderCredentialSourceLabel(provider.credentialSource)} · BYOK{" "}
              {provider.readiness.workspaceByokAvailable ? "present" : "missing"} · Platform key{" "}
              {provider.readiness.environmentManagedAvailable ? "present" : "missing"}
            </Muted>
          </Card>
        ))}
        {!providerCatalog.length ? <Muted>No provider catalog data yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Execution runtime</Text>
        <Muted>{getExecutionRuntimeDescription(health)}</Muted>
        <Divider />
        <InlineRow>
          <Pill tone={getExecutionPostureTone(health?.execution)}>{getExecutionPostureLabel(health?.execution)}</Pill>
          <Pill tone={health?.worker === "external" ? "success" : "warning"}>{getWorkerModeLabel(health?.worker)}</Pill>
          <Pill tone={health?.artifactStore === "gcs" ? "success" : "warning"}>
            {getArtifactStoreLabel(health?.artifactStore)}
          </Pill>
        </InlineRow>
        <MetricGrid>
          <MetricCard label="Adapter" tone="primary" value={getExecutionAdapterLabel(health?.execution.adapterKind)} />
          <MetricCard label="Executor" tone="neutral" value={getExecutionExecutorLabel(health?.execution.executorKind)} />
          <MetricCard
            label="Database"
            tone={health?.database.remote ? "success" : "warning"}
            value={getDatabaseConnectivityLabel(health?.database)}
          />
          <MetricCard
            label="Egress"
            tone={health?.execution.allowlistEgressSupported ? "success" : "warning"}
            value={health?.execution.allowlistEgressSupported ? "allowlist" : "deny-all only"}
          />
          <MetricCard
            label="Remote service"
            tone={health?.execution.remoteServiceConfigured ? "success" : "warning"}
            value={health?.execution.remoteServiceConfigured ? "configured" : "not ready"}
          />
        </MetricGrid>
        <Muted>{getDatabaseConnectivityDescription(health?.database)}</Muted>
        {healthQuery.error instanceof Error ? <Muted>{healthQuery.error.message}</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Provider keys</Text>
        <Muted>Use workspace-scoped keys when billing and policy must follow the project, not the platform default.</Muted>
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
        <Muted>Keep this phone registered so completed jobs and failures can deep-link back into the exact workspace context.</Muted>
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
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Delivery history</Text>
        <Muted>Recent push delivery attempts stay visible for the selected workspace and this phone, so failures are easier to explain and retry safely.</Muted>
        <Divider />
        {notificationDeliveries ? (
          <>
            <MetricGrid>
              <MetricCard label="Workspace deliveries" tone="primary" value={workspaceDeliveries.length} />
              <MetricCard label="This device" tone="success" value={currentDeviceDeliveries.length} />
            </MetricGrid>
            <SectionTitle eyebrow="Workspace" title="Recent deliveries" detail="Latest notification deliveries for the active workspace." />
            {workspaceDeliveries.slice(0, 4).map((delivery) => (
              <Card key={delivery.delivery.id}>
                <InlineRow>
                  <Pill tone={toneForDeliveryStatus(delivery.delivery.status)}>{labelForDeliveryStatus(delivery.delivery.status)}</Pill>
                  <Pill tone="neutral">{delivery.delivery.attemptCount} attempts</Pill>
                </InlineRow>
                <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{delivery.notification.title}</Text>
                <Muted>{delivery.notification.body}</Muted>
                <Muted>{describeDeliveryStatus(delivery.delivery.status)}</Muted>
                <Muted>
                  {delivery.device.platform} device {delivery.device.pushTokenHint}
                </Muted>
                <Muted>
                  {delivery.delivery.lastAttemptAt ? `Last attempt ${formatRelativeTime(delivery.delivery.lastAttemptAt)}` : "No attempt recorded yet."}
                </Muted>
                {delivery.delivery.lastError ? <Muted>{delivery.delivery.lastError}</Muted> : null}
                {delivery.attempts.slice(0, 2).map((attempt) => (
                  <Card key={attempt.id}>
                    <InlineRow>
                      <Pill tone={toneForDeliveryStatus(attempt.outcome)}>{labelForAttemptOutcome(attempt.outcome)}</Pill>
                      <Pill tone="neutral">{attempt.provider}</Pill>
                    </InlineRow>
                    <Muted>{attempt.requestId ? `Provider ticket ${attempt.requestId}` : "No provider ticket id"}</Muted>
                    <Muted>{formatRelativeTime(attempt.startedAt)}</Muted>
                    {attempt.errorMessage ? <Muted>{attempt.errorMessage}</Muted> : null}
                  </Card>
                ))}
              </Card>
            ))}
            {!workspaceDeliveries.length ? <Muted>No workspace delivery history yet.</Muted> : null}
            <SectionTitle eyebrow="Device" title="This phone" detail="Deliveries targeted at the currently signed-in device session." />
            {currentDeviceDeliveries.slice(0, 4).map((delivery) => (
              <Card key={delivery.delivery.id}>
                <InlineRow>
                  <Pill tone={toneForDeliveryStatus(delivery.delivery.status)}>{labelForDeliveryStatus(delivery.delivery.status)}</Pill>
                  <Pill tone="neutral">{delivery.delivery.attemptCount} attempts</Pill>
                </InlineRow>
                <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{delivery.notification.title}</Text>
                <Muted>{delivery.notification.body}</Muted>
                <Muted>{describeDeliveryStatus(delivery.delivery.status)}</Muted>
                <Muted>{delivery.delivery.lastError ?? delivery.device.pushTokenHint}</Muted>
                <Muted>{formatRelativeTime(delivery.notification.createdAt)}</Muted>
              </Card>
            ))}
            {!currentDeviceDeliveries.length ? <Muted>No device delivery history yet.</Muted> : null}
          </>
        ) : (
          <Muted>{notificationDeliveriesQuery.error instanceof Error ? notificationDeliveriesQuery.error.message : "Delivery history loads when a workspace is selected."}</Muted>
        )}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Risk events</Text>
        <Muted>Recent policy and abuse signals stay visible here so workspace health is not hidden behind generic failures.</Muted>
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
