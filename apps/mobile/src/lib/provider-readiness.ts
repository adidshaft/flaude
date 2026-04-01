import type { ApiProviderCatalogEntry, ApiProviderReadiness } from "./api";

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

function formatTokenWindow(value: number) {
  if (value >= 1_000_000) {
    return `${Number((value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1))}M`;
  }
  if (value >= 1_000) {
    return `${Number((value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1))}k`;
  }
  return `${value}`;
}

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

export function getProviderToolUseLabel(toolUse: ApiProviderCatalogEntry["capabilities"]["toolUse"]) {
  switch (toolUse) {
    case "native":
      return "Native tools";
    case "simulated":
      return "Simulated tools";
    case "none":
      return "No tools";
    default:
      return toolUse;
  }
}

export function getProviderVisionLabel(capabilities: ApiProviderCatalogEntry["capabilities"]) {
  if (capabilities.imagesIn && capabilities.imagesOut) {
    return "Images in/out";
  }
  if (capabilities.imagesIn) {
    return "Image input";
  }
  if (capabilities.imagesOut) {
    return "Image output";
  }
  return "Text only";
}

export function getProviderContextWindowLabel(capabilities: ApiProviderCatalogEntry["capabilities"]) {
  return `${formatTokenWindow(capabilities.maxInputTokens)} in · ${formatTokenWindow(capabilities.maxOutputTokens)} out`;
}

export function getProviderCapabilityBadges(provider: ApiProviderCatalogEntry) {
  return [
    provider.capabilities.streaming ? "Streaming" : "Buffered",
    getProviderToolUseLabel(provider.capabilities.toolUse),
    provider.capabilities.structuredOutput ? "Structured output" : "Freeform only",
    getProviderVisionLabel(provider.capabilities),
  ];
}

export function getProviderCapabilitySummary(provider: ApiProviderCatalogEntry) {
  return `${getProviderCapabilityBadges(provider).join(" · ")} · ${getProviderContextWindowLabel(provider.capabilities)}`;
}

export function getProviderRolloutLabel(readiness: ApiProviderReadiness) {
  return readiness.rolloutEnabled ? "Rollout enabled" : "Staged rollout";
}

export function getProviderCredentialPostureLabel(provider: ApiProviderCatalogEntry) {
  if (provider.byokSupported && provider.platformManagedSupported) {
    return "Platform-managed or BYOK";
  }
  if (provider.byokSupported) {
    return "BYOK only";
  }
  if (provider.platformManagedSupported) {
    return "Platform-managed only";
  }
  return "No live credential path";
}

export function getProviderBillingPostureLabel(readiness: ApiProviderReadiness) {
  if (!readiness.rolloutEnabled) {
    return "Staged off. No live provider spend.";
  }
  if (readiness.requestPath === "mock") {
    return "Mock path only. No provider spend.";
  }
  if (!readiness.liveCallable) {
    return "Live spend blocked until credentials and rollout align.";
  }
  if (readiness.credentialSource === "workspace_byok") {
    return "Workspace BYOK is billing the live path. Ledger settles after usage lands.";
  }
  if (readiness.credentialSource === "environment_managed") {
    return "Platform-managed credentials are billing the live path. Ledger settles after usage lands.";
  }
  return "Live billing posture is not ready yet.";
}

export function summarizeProviderCatalog(providers: ApiProviderCatalogEntry[]) {
  return providers.reduce(
    (summary, provider) => {
      if (provider.readiness.liveCallable) {
        summary.callableNow += 1;
      }
      if (provider.readiness.rolloutEnabled === false) {
        summary.stagedOff += 1;
      }
      if (provider.readiness.workspaceByokAvailable || provider.readiness.environmentManagedAvailable) {
        summary.credentialReady += 1;
      }
      if (provider.byokSupported && !provider.platformManagedSupported) {
        summary.byokOnly += 1;
      }
      return summary;
    },
    {
      byokOnly: 0,
      callableNow: 0,
      credentialReady: 0,
      stagedOff: 0,
    },
  );
}
