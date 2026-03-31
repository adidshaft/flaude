import type { ApiProviderCatalogEntry, ApiProviderReadiness } from "./api";

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export function getProviderStatusTone(status: string): Tone {
  if (status === "enabled") {
    return "success";
  }
  if (status === "beta") {
    return "primary";
  }
  if (status === "disabled") {
    return "warning";
  }
  return "neutral";
}

export function getRuntimeModeLabel(runtimeMode: ApiProviderReadiness["runtimeMode"]) {
  return runtimeMode === "live" ? "Live runtime" : "Mock-only runtime";
}

export function getProviderAvailabilityTone(readiness: ApiProviderReadiness): Tone {
  if (readiness.available && readiness.liveCallable) {
    return "success";
  }
  if (readiness.reasonCode === "rollout_disabled") {
    return "neutral";
  }
  if (readiness.requestPath === "mock") {
    return "primary";
  }
  if (readiness.reasonCode === "missing_credentials") {
    return "warning";
  }
  if (readiness.reasonCode === "forced_mock_mode") {
    return "warning";
  }
  return "neutral";
}

export function getProviderAvailabilityLabel(readiness: ApiProviderReadiness) {
  switch (readiness.reasonCode) {
    case "mock_provider":
      return "Ready in mock";
    case "workspace_byok_ready":
    case "environment_ready":
      return "Ready now";
    case "rollout_disabled":
      return "Staged off";
    case "missing_credentials":
      return "Needs key";
    case "workspace_key_configured_but_mock_mode":
    case "environment_key_configured_but_mock_mode":
    case "forced_mock_mode":
      return "Mock-only here";
    default:
      return "Checking";
  }
}

export function getProviderActionLabel(readiness: ApiProviderReadiness) {
  switch (readiness.reasonCode) {
    case "mock_provider":
      return "Use this for safe rehearsal, UI checks, and low-risk flows.";
    case "workspace_byok_ready":
      return "This workspace key can send live requests right now.";
    case "environment_ready":
      return "Platform-managed credentials are available for live requests.";
    case "missing_credentials":
      return "Add a workspace key or platform-managed key before sending a live turn.";
    case "rollout_disabled":
      return "Credentials may exist, but staged rollout keeps this provider disabled until operators enable it.";
    case "workspace_key_configured_but_mock_mode":
      return "A workspace key exists, but this environment still routes to mock responses.";
    case "environment_key_configured_but_mock_mode":
      return "A platform key exists, but this environment still routes to mock responses.";
    case "forced_mock_mode":
      return "Switch the runtime to live before enabling real provider traffic.";
    default:
      return readiness.summary;
  }
}

export function getProviderCredentialSourceLabel(source: ApiProviderReadiness["credentialSource"]) {
  switch (source) {
    case "workspace_byok":
      return "Workspace key";
    case "environment_managed":
      return "Platform key";
    case "mock":
      return "Mock path";
    case "unavailable":
      return "No key";
    default:
      return source;
  }
}

export function getProviderRequestPathLabel(path: ApiProviderReadiness["requestPath"]) {
  switch (path) {
    case "live":
      return "Live path";
    case "mock":
      return "Mock path";
    case "disabled":
      return "Blocked";
    default:
      return path;
  }
}

export function getProviderDisplayName(providerId: ApiProviderReadiness["providerId"]) {
  switch (providerId) {
    case "mock":
      return "Mock";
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

export function getProviderCostLabel(costTier: ApiProviderCatalogEntry["costTier"]) {
  switch (costTier) {
    case "low":
      return "Lower cost";
    case "medium":
      return "Balanced cost";
    case "high":
      return "Higher cost";
    default:
      return costTier;
  }
}

export function getProviderPickerLabel(provider: ApiProviderCatalogEntry) {
  return `${getProviderDisplayName(provider.providerId)} · ${getProviderAvailabilityLabel(provider.readiness)}`;
}

export function getProviderRolloutLabel(readiness: ApiProviderReadiness) {
  return readiness.rolloutEnabled ? "Rollout enabled" : "Staged rollout";
}
