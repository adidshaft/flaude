import type { ApiAdminRuntimePosture, ApiHealth, ApiRiskEvent } from "./api";
import type { RealtimeStatus } from "./realtime";

type ExecutionHealth = ApiHealth["execution"];

export function getExecutionPostureLabel(health?: ExecutionHealth | null) {
  if (!health) {
    return "checking";
  }

  if (health.adapterKind === "managed_vendor" && health.remoteServiceConfigured) {
    return health.executorKind === "managed_vendor" ? "isolated sandbox" : "remote service";
  }

  if (health.adapterKind === "managed_vendor") {
    return "remote misconfigured";
  }

  return "local fallback";
}

export function getActivationStatusLabel(activation?: ApiAdminRuntimePosture["activation"] | null) {
  if (!activation) {
    return "Checking activation";
  }

  if (!activation.liveReady) {
    return "Blocked";
  }

  if (activation.warnings.length > 0) {
    return "Ready with review";
  }

  return "Ready for live";
}

export function getActivationStatusTone(
  activation?: ApiAdminRuntimePosture["activation"] | null,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  if (!activation) {
    return "warning";
  }

  if (!activation.liveReady) {
    return "danger";
  }

  if (activation.warnings.length > 0) {
    return "warning";
  }

  return "success";
}

export function getActivationItemTone(
  severity: "blocker" | "warning",
): "danger" | "neutral" | "primary" | "success" | "warning" {
  return severity === "blocker" ? "danger" : "warning";
}

export function getActivationProviderLabel(
  providerId: ApiAdminRuntimePosture["activation"]["providers"][number]["providerId"],
) {
  switch (providerId) {
    case "openai":
      return "OpenAI";
    case "anthropic":
      return "Anthropic";
    case "gemini":
      return "Gemini";
    default:
      return providerId;
  }
}

export function getRiskEventStatusLabel(status?: ApiRiskEvent["status"] | null) {
  if (!status) {
    return "Open";
  }

  switch (status) {
    case "acknowledged":
      return "Acknowledged";
    case "resolved":
      return "Resolved";
    case "snoozed":
      return "Snoozed";
    default:
      return status
        .replaceAll("_", " ")
        .replace(/\b\w/g, (character) => character.toUpperCase());
  }
}

export function getRiskEventStatusTone(
  status?: ApiRiskEvent["status"] | null,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  switch (status) {
    case "acknowledged":
    case "resolved":
      return "success";
    case "snoozed":
      return "primary";
    case "open":
    default:
      return "warning";
  }
}

export function getRiskEventAcknowledgementLabel(
  event: Pick<
    ApiRiskEvent,
    | "acknowledgedAt"
    | "acknowledgedByUserId"
    | "resolvedAt"
    | "resolvedByUserId"
    | "resolutionNote"
    | "status"
  >,
) {
  if (event.status === "resolved" && event.resolvedAt) {
    const note = event.resolutionNote?.trim();
    if (note) {
      return `Resolved with note: ${note}`;
    }

    if (event.resolvedByUserId) {
      return `Resolved by ${event.resolvedByUserId}`;
    }

    return "Resolved";
  }

  if (!event.acknowledgedAt) {
    return "Not acknowledged yet";
  }

  const note = event.resolutionNote?.trim();
  if (note) {
    return `Acknowledged with note: ${note}`;
  }

  if (event.acknowledgedByUserId) {
    return `Acknowledged by ${event.acknowledgedByUserId}`;
  }

  return "Acknowledged";
}

export function getExecutionPostureTone(
  health?: ExecutionHealth | null,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  if (!health) {
    return "warning";
  }

  if (health.adapterKind === "managed_vendor" && health.remoteServiceConfigured) {
    return health.executorKind === "managed_vendor" ? "success" : "warning";
  }

  if (health.adapterKind === "managed_vendor") {
    return "danger";
  }

  return "warning";
}

export function getExecutionRuntimeDescription(health?: ApiHealth | null) {
  if (!health) {
    return "Checking whether Flaude will use the remote sandbox service or a local fallback runner.";
  }

  if (health.execution.adapterKind === "managed_vendor" && health.execution.remoteServiceConfigured) {
    if (health.execution.executorKind === "managed_vendor") {
      const egress = health.execution.allowlistEgressSupported
        ? "Allowlisted outbound access can be enforced when the policy enables it."
        : "This executor does not advertise allowlisted outbound access.";
      return `Commands run through a remote isolated executor. ${egress}`;
    }

    return "Commands traverse the remote execution service, but the active executor is still local-process. Durable replay exists, yet outbound isolation is not guaranteed on this executor.";
  }

  if (health.execution.adapterKind === "managed_vendor") {
    return "Managed sandbox mode is selected, but the remote service is not fully configured yet. Runs will fail closed instead of silently falling back.";
  }

  return "Commands are using the local fallback runner in this setup. That keeps the app usable, but it is not the same as isolated remote sandboxing.";
}

export function getRunScreenTitle(health?: ApiHealth | null) {
  if (!health) {
    return "Checking execution runtime";
  }

  if (health.execution.adapterKind === "managed_vendor" && health.execution.remoteServiceConfigured) {
    return health.execution.executorKind === "managed_vendor"
      ? "Isolated sandbox commands"
      : "Remote service commands";
  }

  return "Local fallback commands";
}

export function getRunErrorLabel(errorCode: string | null, status: string) {
  if (status === "canceling") {
    return "Cancel requested";
  }
  if (status === "canceled") {
    return "Canceled";
  }
  if (status === "timed_out") {
    return "Timed out";
  }

  switch (errorCode) {
    case "policy_blocked":
      return "Blocked by policy";
    case "adapter_unavailable":
      return "Remote adapter unavailable";
    case "network_unavailable":
      return "Egress unsupported";
    case "sandbox_failed":
      return "Sandbox command failed";
    case "sandbox_interrupted":
      return "Sandbox interrupted";
    case "cleanup_failed":
      return "Cleanup failed";
    case "stale_state":
      return "State mismatch";
    default:
      return null;
  }
}

export function getExecutionAdapterLabel(adapterKind?: ExecutionHealth["adapterKind"]) {
  switch (adapterKind) {
    case "managed_vendor":
      return "Remote sandbox adapter";
    case "local_process":
      return "Local process runner";
    default:
      return "Unknown adapter";
  }
}

export function getExecutionExecutorLabel(executorKind?: ExecutionHealth["executorKind"]) {
  switch (executorKind) {
    case "managed_vendor":
      return "Remote sandbox service";
    case "local_process":
      return "Control-plane host";
    default:
      return "Unknown executor";
  }
}

export function getWorkerModeLabel(worker?: ApiHealth["worker"]) {
  switch (worker) {
    case "external":
      return "External worker";
    case "embedded":
      return "Embedded worker";
    default:
      return "Worker unknown";
  }
}

export function getArtifactStoreLabel(artifactStore?: ApiHealth["artifactStore"]) {
  switch (artifactStore) {
    case "gcs":
      return "Cloud artifacts";
    case "local":
      return "Local artifacts";
    default:
      return "Artifacts unknown";
  }
}

export function getDatabaseConnectivityLabel(database?: ApiHealth["database"] | null) {
  switch (database?.connectivityMode) {
    case "private_ip":
      return "Private VPC Postgres";
    case "connector":
      return "Cloud SQL connector";
    case "local":
      return "Embedded PGlite";
    default:
      return "Database unknown";
  }
}

export function getDatabaseConnectivityDescription(database?: ApiHealth["database"] | null) {
  switch (database?.connectivityMode) {
    case "private_ip":
      return "API and worker reach Cloud SQL through the Flaude VPC instead of the connector socket path.";
    case "connector":
      return "API and worker still depend on the Cloud SQL connector socket path.";
    case "local":
      return "The control plane is running on the embedded local database path.";
    default:
      return "Checking how the control plane is reaching its database.";
  }
}

export function getWorkerVpcEgressLabel(
  useVpcConnector?: boolean,
  vpcEgress?: ApiAdminRuntimePosture["rollout"]["workerVpcEgress"],
) {
  if (!useVpcConnector) {
    return "direct internet";
  }

  if (vpcEgress === "all-traffic") {
    return "VPC all traffic";
  }

  if (vpcEgress === "private-ranges-only") {
    return "private ranges only";
  }

  return "egress unset";
}

export function getImageReferenceModeLabel(
  imageReferenceMode?: ApiAdminRuntimePosture["rollout"]["imageReferenceMode"],
) {
  switch (imageReferenceMode) {
    case "digest":
      return "Digest pinned";
    case "tag":
      return "Tag only";
    default:
      return "Unknown pinning";
  }
}

export function getLiveProviderTrafficTone(
  posture?: ApiAdminRuntimePosture["liveProviderTraffic"] | null,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  if (!posture) {
    return "warning";
  }

  switch (posture.reasonCode) {
    case "cloud_nat_enabled":
    case "direct_egress":
      return "success";
    case "mock_mode":
      return "warning";
    case "private_ranges_only":
    case "cloud_nat_missing":
      return "danger";
    default:
      return "neutral";
  }
}

export function getLiveProviderTrafficLabel(
  posture?: ApiAdminRuntimePosture["liveProviderTraffic"] | null,
) {
  if (!posture) {
    return "Checking live path";
  }

  switch (posture.reasonCode) {
    case "cloud_nat_enabled":
      return "Live path ready";
    case "direct_egress":
      return "Direct live path";
    case "private_ranges_only":
      return "Live path blocked";
    case "cloud_nat_missing":
      return "Cloud NAT required";
    case "mock_mode":
    default:
      return "Mock mode only";
  }
}

export function getRealtimeStatusLabel(status: RealtimeStatus) {
  switch (status) {
    case "connected":
      return "live connected";
    case "connecting":
      return "opening live stream";
    case "reconnecting":
      return "reconnecting";
    case "offline":
      return "stream offline";
    case "idle":
    default:
      return "stream idle";
  }
}

export function getRealtimeStatusTone(
  status: RealtimeStatus,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  switch (status) {
    case "connected":
      return "success";
    case "connecting":
    case "reconnecting":
      return "warning";
    case "offline":
      return "danger";
    case "idle":
    default:
      return "neutral";
  }
}

export function getRealtimeStatusDescription(status: RealtimeStatus) {
  switch (status) {
    case "connected":
      return "Live logs are attached and new events should appear in real time.";
    case "connecting":
      return "Opening the live event stream for the selected job.";
    case "reconnecting":
      return "The socket dropped. Flaude is reconnecting while durable job history remains the source of truth.";
    case "offline":
      return "The live stream is offline. Use refresh to reload durable job state while the connection recovers.";
    case "idle":
    default:
      return "Select a job to attach the live event stream.";
  }
}
