import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type {
  ChatMessage,
  ConversationMode,
  ProjectFile,
  ProviderCredentialSource,
  ProviderId,
  ProviderModel,
  ProviderReadiness,
  ProviderReadinessReason,
  RuntimeMode,
} from "@flaude/contracts";

export type RuntimeProviderConfig = {
  openaiApiKey?: string;
  anthropicApiKey?: string;
  googleApiKey?: string;
  forceMock?: boolean;
  liveProviderAllowlist?: ProviderId[];
};

export type ProviderCredentialSelection = {
  apiKey: string | null;
  configured: boolean;
  providerId: ProviderId;
  source: ProviderCredentialSource;
};

export type ProviderCredentialInput = {
  workspaceProviderKey?: string | null;
};

export type ContextBudgetInput = {
  modelLimit: number;
  reservedOutput: number;
  systemPromptBudget: number;
  toolSchemaBudget: number;
  retrievalBudget: number;
  safetyMargin?: number;
};

export type ContextBudgetResult = {
  usableContext: number;
  safetyMargin: number;
};

export type TokenEstimate = {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedTotalTokens: number;
  confidence: "high" | "medium" | "low";
};

export type RuntimeChatRequest = {
  providerId: ProviderId;
  modelId: string;
  conversationMode?: ConversationMode;
  historySummary?: string | null;
  prompt: string;
  history: Array<Pick<ChatMessage, "content" | "role">>;
  workspaceName: string;
  projectName?: string | null;
};

export type RuntimeChatResult = {
  content: string;
  usage: {
    estimatedInputTokens: number;
    actualInputTokens: number;
    actualOutputTokens: number;
    actualTotalTokens: number;
    estimatedCostCents: number;
    actualCostCents: number;
    estimateConfidence: TokenEstimate["confidence"];
    providerRequestId: string | null;
    settlementSource: "provider_reported" | "estimated_fallback";
  };
};

export type PricingMeterKind =
  | "chat_tokens"
  | "terminal_wall_time"
  | "build_static_preview"
  | "deploy_artifact";

export type PricingEstimate = {
  billingBasis: "execution_measured" | "internal_fixed" | "provider_settled";
  estimateConfidence: TokenEstimate["confidence"];
  estimateCostCents: number;
  estimateTokens: number;
  meterKind: PricingMeterKind;
  pricingVersion: string;
};

const MODEL_CATALOG: ProviderModel[] = [
  {
    providerId: "mock",
    modelId: "mock/ship-fast",
    label: "Mock Ship Fast",
    byokSupported: false,
    platformManagedSupported: true,
    capabilities: {
      streaming: true,
      toolUse: "simulated",
      structuredOutput: true,
      imagesIn: false,
      imagesOut: false,
      maxInputTokens: 32_000,
      maxOutputTokens: 8_000,
    },
    costTier: "low",
    status: "enabled",
  },
  {
    providerId: "openai",
    modelId: "openai/gpt-5.4",
    label: "OpenAI GPT-5.4",
    byokSupported: true,
    platformManagedSupported: true,
    capabilities: {
      streaming: true,
      toolUse: "native",
      structuredOutput: true,
      imagesIn: true,
      imagesOut: false,
      maxInputTokens: 400_000,
      maxOutputTokens: 128_000,
    },
    costTier: "high",
    status: "beta",
  },
  {
    providerId: "anthropic",
    modelId: "anthropic/claude-sonnet",
    label: "Anthropic Claude Sonnet",
    byokSupported: true,
    platformManagedSupported: true,
    capabilities: {
      streaming: true,
      toolUse: "native",
      structuredOutput: true,
      imagesIn: true,
      imagesOut: false,
      maxInputTokens: 200_000,
      maxOutputTokens: 64_000,
    },
    costTier: "high",
    status: "beta",
  },
  {
    providerId: "gemini",
    modelId: "google/gemini-2.5-pro",
    label: "Google Gemini 2.5 Pro",
    byokSupported: true,
    platformManagedSupported: true,
    capabilities: {
      streaming: true,
      toolUse: "native",
      structuredOutput: true,
      imagesIn: true,
      imagesOut: false,
      maxInputTokens: 1_000_000,
      maxOutputTokens: 64_000,
    },
    costTier: "medium",
    status: "beta",
  },
];

export const PRICING_VERSION = "2026-04-01";

const CHAT_COST_RATES_PER_1K_TOKENS_CENTS: Record<string, number> = {
  "mock/ship-fast": 1,
  "openai/gpt-5.4": 8,
  "anthropic/claude-sonnet": 7,
  "google/gemini-2.5-pro": 5,
};

const DEFAULT_CHAT_RATE_PER_1K_TOKENS_CENTS = 3;

const CONVERSATION_MODE_OUTPUT_BUDGET: Record<ConversationMode, number> = {
  fast: 520,
  planning: 1_000,
};

const TERMINAL_EXECUTION_PRICING = {
  billingBasis: "execution_measured" as const,
  centsPer15SecondBlock: 1,
  defaultEstimatedDurationMs: 30_000,
  meterKind: "terminal_wall_time" as const,
};

const BUILD_STATIC_PREVIEW_PRICING = {
  billingBasis: "internal_fixed" as const,
  fixedCostCents: 12,
  meterKind: "build_static_preview" as const,
};

const DEPLOY_ARTIFACT_PRICING = {
  billingBasis: "internal_fixed" as const,
  fixedCostCents: 25,
  meterKind: "deploy_artifact" as const,
};

const DEFAULT_LIVE_PROVIDER_ALLOWLIST: ProviderId[] = ["openai"];

export function resolveProviderCredential(
  providerId: ProviderId,
  config: RuntimeProviderConfig,
  input: ProviderCredentialInput = {},
): ProviderCredentialSelection {
  const workspaceKey = normalizeSecret(input.workspaceProviderKey);
  const environmentKey = getEnvironmentKey(providerId, config);

  if (providerId === "mock") {
    return {
      apiKey: null,
      configured: true,
      providerId,
      source: "mock",
    };
  }

  if (config.forceMock) {
    return {
      apiKey: workspaceKey ?? environmentKey,
      configured: false,
      providerId,
      source: workspaceKey
        ? "workspace_byok"
        : environmentKey
          ? "environment_managed"
          : "mock",
    };
  }

  if (workspaceKey) {
    return {
      apiKey: workspaceKey,
      configured: true,
      providerId,
      source: "workspace_byok",
    };
  }

  if (environmentKey) {
    return {
      apiKey: environmentKey,
      configured: true,
      providerId,
      source: "environment_managed",
    };
  }

  return {
    apiKey: null,
    configured: false,
    providerId,
    source: "unavailable",
  };
}

export function isProviderConfigured(
  providerId: ProviderId,
  config: RuntimeProviderConfig,
  input: ProviderCredentialInput = {},
) {
  return resolveProviderCredential(providerId, config, input).configured;
}

export function getProviderCredentialSummary(
  providerId: ProviderId,
  config: RuntimeProviderConfig,
  input: ProviderCredentialInput = {},
) {
  const credential = resolveProviderCredential(providerId, config, input);
  return {
    configured: credential.configured,
    providerId: credential.providerId,
    source: credential.source,
  };
}

export function getRuntimeMode(config: RuntimeProviderConfig = {}): RuntimeMode {
  return config.forceMock ? "mock" : "live";
}

export function getProviderReadiness(
  providerId: ProviderId,
  config: RuntimeProviderConfig,
  input: ProviderCredentialInput = {},
): ProviderReadiness {
  const runtimeMode = getRuntimeMode(config);
  const workspaceByokAvailable = Boolean(normalizeSecret(input.workspaceProviderKey));
  const environmentManagedAvailable = Boolean(getEnvironmentKey(providerId, config));
  const credential = resolveProviderCredential(providerId, config, input);
  const rolloutEnabled = isProviderEnabledForLiveRollout(providerId, config);
  const credentialSource: ProviderCredentialSource =
    providerId === "mock"
      ? "mock"
      : workspaceByokAvailable
        ? "workspace_byok"
        : environmentManagedAvailable
          ? "environment_managed"
          : "unavailable";

  if (providerId === "mock") {
    return {
      providerId,
      runtimeMode,
      credentialSource,
      configured: credential.configured,
      rolloutEnabled: true,
      environmentManagedAvailable: false,
      workspaceByokAvailable: false,
      available: true,
      liveCallable: false,
      requestPath: "mock",
      reasonCode: "mock_provider",
      summary: "Deterministic mock execution is available for this provider path.",
    };
  }

  if (runtimeMode === "mock") {
    const reasonCode: ProviderReadinessReason = workspaceByokAvailable
      ? "workspace_key_configured_but_mock_mode"
      : environmentManagedAvailable
        ? "environment_key_configured_but_mock_mode"
        : "forced_mock_mode";

    return {
      providerId,
      runtimeMode,
      credentialSource,
      configured: credential.configured,
      rolloutEnabled,
      environmentManagedAvailable,
      workspaceByokAvailable,
      available: false,
      liveCallable: false,
      requestPath: "disabled",
      reasonCode,
      summary: workspaceByokAvailable
        ? "Workspace BYOK is configured, but this Flaude environment is pinned to mock mode."
        : environmentManagedAvailable
          ? "Platform-managed credentials are configured, but this Flaude environment is pinned to mock mode."
          : "This Flaude environment is pinned to mock mode, so live providers stay disabled until runtime mode changes.",
    };
  }

  if (!rolloutEnabled) {
    return {
      providerId,
      runtimeMode,
      credentialSource,
      configured: credential.configured,
      rolloutEnabled,
      environmentManagedAvailable,
      workspaceByokAvailable,
      available: false,
      liveCallable: false,
      requestPath: "disabled",
      reasonCode: "rollout_disabled",
      summary: "This provider remains visible, but staged rollout keeps live traffic disabled until the operator enables it.",
    };
  }

  if (workspaceByokAvailable) {
    return {
      providerId,
      runtimeMode,
      credentialSource,
      configured: credential.configured,
      rolloutEnabled,
      environmentManagedAvailable,
      workspaceByokAvailable,
      available: true,
      liveCallable: true,
      requestPath: "live",
      reasonCode: "workspace_byok_ready",
      summary: "Workspace BYOK is configured and ready for live requests.",
    };
  }

  if (environmentManagedAvailable) {
    return {
      providerId,
      runtimeMode,
      credentialSource,
      configured: credential.configured,
      rolloutEnabled,
      environmentManagedAvailable,
      workspaceByokAvailable,
      available: true,
      liveCallable: true,
      requestPath: "live",
      reasonCode: "environment_ready",
      summary: "Platform-managed credentials are configured and ready for live requests.",
    };
  }

  return {
    providerId,
    runtimeMode,
    credentialSource,
    configured: credential.configured,
    rolloutEnabled,
    environmentManagedAvailable,
    workspaceByokAvailable,
    available: false,
    liveCallable: false,
    requestPath: "disabled",
    reasonCode: "missing_credentials",
    summary: "No workspace BYOK or platform-managed API key is configured for this provider.",
  };
}

export function getModelCatalog(config: RuntimeProviderConfig = {}, input: ProviderCredentialInput = {}) {
  return MODEL_CATALOG.map((model) => {
    if (model.providerId === "mock") {
      return model;
    }

    const readiness = getProviderReadiness(model.providerId, config, input);
    return {
      ...model,
      status: readiness.available ? model.status : "disabled",
    } satisfies ProviderModel;
  });
}

export function calculateContextBudget(input: ContextBudgetInput): ContextBudgetResult {
  const safetyMargin = input.safetyMargin ?? Math.round(input.modelLimit * 0.12);
  const usableContext =
    input.modelLimit -
    input.reservedOutput -
    input.systemPromptBudget -
    input.toolSchemaBudget -
    input.retrievalBudget -
    safetyMargin;

  return {
    usableContext: Math.max(usableContext, 0),
    safetyMargin,
  };
}

export function estimateTokens(parts: string[], reservedOutput = 900): TokenEstimate {
  const totalChars = parts.join("\n").length;
  const estimatedInputTokens = Math.ceil(totalChars / 4);
  const estimatedOutputTokens = reservedOutput;
  return {
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedTotalTokens: estimatedInputTokens + estimatedOutputTokens,
    confidence: totalChars > 30_000 ? "medium" : "high",
  };
}

export function getChatRatePer1kTokensCents(modelId: string) {
  return CHAT_COST_RATES_PER_1K_TOKENS_CENTS[modelId] ?? DEFAULT_CHAT_RATE_PER_1K_TOKENS_CENTS;
}

export function priceChatTokens(modelId: string, totalTokens: number) {
  return Math.ceil((Math.max(totalTokens, 0) / 1000) * getChatRatePer1kTokensCents(modelId));
}

export function estimateChatRequestUsage(request: RuntimeChatRequest) {
  const prompt = buildRuntimePrompt(request);
  const estimate = estimateTokens([prompt], CONVERSATION_MODE_OUTPUT_BUDGET[request.conversationMode ?? "planning"]);

  return {
    billingBasis: "provider_settled" as const,
    estimate,
    estimatedCostCents: priceChatTokens(request.modelId, estimate.estimatedTotalTokens),
    meterKind: "chat_tokens" as const,
    pricingVersion: PRICING_VERSION,
    prompt,
  };
}

function calculateCommandTokenEstimate(command: string) {
  return Math.max(command.length * 2, 32);
}

function calculateProjectFileTokenEstimate(files: ProjectFile[]) {
  return Math.max(Math.ceil(files.reduce((sum, file) => sum + file.content.length, 0) / 4), 64);
}

function calculateExecutionCostCents(durationMs: number) {
  return Math.max(1, Math.ceil(Math.max(durationMs, 0) / 15_000) * TERMINAL_EXECUTION_PRICING.centsPer15SecondBlock);
}

export function estimateTerminalCommandUsage(command: string): PricingEstimate {
  return {
    billingBasis: TERMINAL_EXECUTION_PRICING.billingBasis,
    estimateConfidence: "medium",
    estimateCostCents: calculateExecutionCostCents(TERMINAL_EXECUTION_PRICING.defaultEstimatedDurationMs),
    estimateTokens: calculateCommandTokenEstimate(command),
    meterKind: TERMINAL_EXECUTION_PRICING.meterKind,
    pricingVersion: PRICING_VERSION,
  };
}

export function settleTerminalCommandUsage(command: string, durationMs: number) {
  return {
    actualCostCents: calculateExecutionCostCents(durationMs),
    actualTokens: calculateCommandTokenEstimate(command),
    billingBasis: TERMINAL_EXECUTION_PRICING.billingBasis,
    meterKind: TERMINAL_EXECUTION_PRICING.meterKind,
    pricingVersion: PRICING_VERSION,
  };
}

export function estimateBuildUsage(files: ProjectFile[]): PricingEstimate {
  return {
    billingBasis: BUILD_STATIC_PREVIEW_PRICING.billingBasis,
    estimateConfidence: "high",
    estimateCostCents: BUILD_STATIC_PREVIEW_PRICING.fixedCostCents,
    estimateTokens: calculateProjectFileTokenEstimate(files),
    meterKind: BUILD_STATIC_PREVIEW_PRICING.meterKind,
    pricingVersion: PRICING_VERSION,
  };
}

export function estimateDeployUsage(files: ProjectFile[]): PricingEstimate {
  return {
    billingBasis: DEPLOY_ARTIFACT_PRICING.billingBasis,
    estimateConfidence: "high",
    estimateCostCents: DEPLOY_ARTIFACT_PRICING.fixedCostCents,
    estimateTokens: calculateProjectFileTokenEstimate(files),
    meterKind: DEPLOY_ARTIFACT_PRICING.meterKind,
    pricingVersion: PRICING_VERSION,
  };
}

export function compactConversation(messages: Array<Pick<ChatMessage, "content" | "role">>, limit = 10) {
  const keep = messages.slice(-limit);
  const summaryNeeded = messages.length > limit;
  return {
    summaryNeeded,
    messages: keep,
    summary: summaryNeeded ? buildConversationHistorySummary(messages.slice(0, -limit)) : null,
  };
}

export function getConversationModeHistoryLimit(conversationMode: ConversationMode = "planning") {
  return conversationMode === "fast" ? 8 : 14;
}

export function getConversationModeSummaryLookback(conversationMode: ConversationMode = "planning") {
  return conversationMode === "fast" ? 4 : 6;
}

function compactSummarySnippet(content: string, maxLength = 96) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "";
  }
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

export function buildConversationHistorySummary(
  omittedMessagesOrHistory: number | Array<Pick<ChatMessage, "content" | "role">>,
) {
  const omittedMessages = Array.isArray(omittedMessagesOrHistory)
    ? omittedMessagesOrHistory
    : Array.from({ length: Math.max(0, omittedMessagesOrHistory) }, () => null);
  const omittedCount = omittedMessages.length;

  if (omittedCount <= 0) {
    return null;
  }

  if (!Array.isArray(omittedMessagesOrHistory)) {
    return `Compacted ${omittedCount} older messages to keep current intent, active constraints, and recent tool results.`;
  }

  const recentOmitted = omittedMessagesOrHistory
    .slice(-3)
    .map((message) => {
      const snippet = compactSummarySnippet(message.content);
      if (!snippet) {
        return null;
      }
      return `${message.role}: ${snippet}`;
    })
    .filter((message): message is string => Boolean(message));

  if (!recentOmitted.length) {
    return `Compacted ${omittedCount} older messages to keep current intent, active constraints, and recent tool results.`;
  }

  return `Compacted ${omittedCount} older messages. Recent omitted context: ${recentOmitted.join(" | ")}`;
}

function getConversationModeRuntimePolicy(conversationMode: ConversationMode = "planning") {
  if (conversationMode === "fast") {
    return {
      historyLimit: getConversationModeHistoryLimit("fast"),
      instruction:
        "Conversation mode: Fast. Prefer direct execution, lower latency, fewer exploratory branches, and concise responses unless risk or ambiguity requires more detail.",
      liveOutputRatio: 0.55,
      summary:
        "Fast is a runtime bias only. Flaude shortens the working set and response budget, but it does not enable provider-native low-latency controls beyond what this backend currently exposes.",
    };
  }

  return {
    historyLimit: getConversationModeHistoryLimit("planning"),
    instruction:
      "Conversation mode: Planning. Think through dependencies, sequence work carefully, surface tradeoffs, and use deeper multi-step reasoning before execution when the task benefits from it.",
    liveOutputRatio: 1,
    summary:
      "Planning is a runtime bias only. Flaude preserves more recent conversation context and allows a fuller response budget, but it is not claiming provider-native reasoning controls.",
  };
}

export function buildRuntimePrompt(request: RuntimeChatRequest) {
  const policy = getConversationModeRuntimePolicy(request.conversationMode);
  const compacted = compactConversation(request.history, policy.historyLimit);
  const historySummary = request.historySummary ?? compacted.summary;
  const historyBlock = compacted.messages
    .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
    .join("\n\n");

  return [
    "You are Flaude, a mobile-first AI workspace assistant.",
    `Workspace: ${request.workspaceName}`,
    request.projectName ? `Project: ${request.projectName}` : null,
    policy.instruction,
    policy.summary,
    historySummary ? `Context summary: ${historySummary}` : null,
    "Keep answers practical, transparent about risk, and optimized for mobile review.",
    historyBlock ? `Recent conversation:\n${historyBlock}` : null,
    `User request:\n${request.prompt}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function streamChatResponse(
  request: RuntimeChatRequest,
  config: RuntimeProviderConfig,
  onDelta: (chunk: string) => Promise<void> | void,
  credentialInput: ProviderCredentialInput = {},
): Promise<RuntimeChatResult> {
  const pricedEstimate = estimateChatRequestUsage(request);
  const prompt = pricedEstimate.prompt;
  const estimate = pricedEstimate.estimate;
  const catalog = getModelCatalog(config, credentialInput);
  const model = catalog.find(
    (entry) => entry.providerId === request.providerId && entry.modelId === request.modelId,
  );

  if (!model) {
    throw createRuntimeError("provider_schema_mismatch", "Selected model is not in the provider catalog.");
  }

  const credential = resolveProviderCredential(request.providerId, config, credentialInput);
  const liveEnabled = credential.configured && credential.source !== "mock";
  const result =
    request.providerId === "mock" || credential.source === "mock"
      ? { content: await streamTextResponse(createMockResponse(request), onDelta), requestId: null, usage: null }
      : liveEnabled
        ? await streamLiveProviderResponse(request, credential.apiKey!, model, prompt, estimate, onDelta)
        : {
            content: await streamTextResponse(createProviderFallbackResponse(request, credential), onDelta),
            requestId: null,
            usage: null,
          };

  const actualInputTokens = result.usage?.actualInputTokens ?? estimate.estimatedInputTokens;
  const actualOutputTokens = result.usage?.actualOutputTokens ?? Math.ceil(result.content.length / 4);
  const actualTotalTokens = result.usage?.actualTotalTokens ?? actualInputTokens + actualOutputTokens;
  const estimatedCostCents = pricedEstimate.estimatedCostCents;
  const actualCostCents = priceChatTokens(model.modelId, actualTotalTokens);

  return {
    content: result.content.trim(),
    usage: {
      estimatedInputTokens: estimate.estimatedInputTokens,
      actualInputTokens,
      actualOutputTokens,
      actualTotalTokens,
      estimatedCostCents,
      actualCostCents,
      estimateConfidence: estimate.confidence,
      providerRequestId: result.requestId,
      settlementSource: result.usage ? "provider_reported" : "estimated_fallback",
    },
  };
}

export function createRuntimeError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

async function streamLiveProviderResponse(
  request: RuntimeChatRequest,
  apiKey: string,
  model: ProviderModel,
  prompt: string,
  estimate: TokenEstimate,
  onDelta: (chunk: string) => Promise<void> | void,
): Promise<ProviderStreamResult> {
  const policy = getConversationModeRuntimePolicy(request.conversationMode);
  const maxOutputTokens = Math.max(
    1,
    Math.min(model.capabilities.maxOutputTokens, Math.ceil(estimate.estimatedOutputTokens * policy.liveOutputRatio)),
  );
  const remoteModelId = resolveRemoteModelId(request.modelId);

  switch (request.providerId) {
    case "openai":
      return streamOpenAIResponse(apiKey, remoteModelId, prompt, maxOutputTokens, estimate, onDelta);
    case "anthropic":
      return streamAnthropicResponse(apiKey, remoteModelId, prompt, maxOutputTokens, estimate, onDelta);
    case "gemini":
      return streamGeminiResponse(apiKey, remoteModelId, prompt, maxOutputTokens, estimate, onDelta);
    case "mock":
      return { content: await streamTextResponse(createMockResponse(request), onDelta), requestId: null, usage: null };
  }

  throw createRuntimeError("provider_schema_mismatch", "Selected provider does not have a live adapter.");
}

async function streamOpenAIResponse(
  apiKey: string,
  modelId: string,
  prompt: string,
  maxOutputTokens: number,
  estimate: TokenEstimate,
  onDelta: (chunk: string) => Promise<void> | void,
): Promise<ProviderStreamResult> {
  const client = new OpenAI({ apiKey });
  const stream = await client.responses.create({
    input: prompt,
    max_output_tokens: maxOutputTokens,
    model: modelId,
    stream: true,
  });

  let content = "";
  let usage: ProviderUsage | null = null;
  let requestId: string | null = null;

  for await (const event of stream as AsyncIterable<Record<string, unknown>>) {
    const eventType = getString(event.type);
    requestId ??= extractOpenAIRequestId(event);
    if (eventType === "response.output_text.delta") {
      const delta = getString(event.delta);
      if (delta) {
        content += delta;
        await onDelta(delta);
      }
    }

    if (eventType === "response.completed") {
      usage = extractOpenAIUsage(event);
    }
  }

  return finalizeProviderResponse(content, estimate, usage, requestId);
}

async function streamAnthropicResponse(
  apiKey: string,
  modelId: string,
  prompt: string,
  maxOutputTokens: number,
  estimate: TokenEstimate,
  onDelta: (chunk: string) => Promise<void> | void,
): Promise<ProviderStreamResult> {
  const client = new Anthropic({ apiKey });
  const stream = client.messages.stream({
    max_tokens: maxOutputTokens,
    messages: [{ content: prompt, role: "user" }],
    model: modelId,
  });

  let content = "";
  let usage: ProviderUsage | null = null;
  let flush = Promise.resolve();

  stream.on("text", (text) => {
    content += text;
    flush = flush.then(() => onDelta(text));
  });

  const message = await stream.finalMessage();
  await flush;
  usage = extractAnthropicUsage(message);
  const requestId = extractAnthropicRequestId(message);

  return finalizeProviderResponse(content, estimate, usage, requestId);
}

async function streamGeminiResponse(
  apiKey: string,
  modelId: string,
  prompt: string,
  maxOutputTokens: number,
  estimate: TokenEstimate,
  onDelta: (chunk: string) => Promise<void> | void,
): Promise<ProviderStreamResult> {
  const client = new GoogleGenAI({ apiKey });
  const stream = await client.models.generateContentStream({
    config: {
      maxOutputTokens,
    },
    contents: prompt,
    model: modelId,
  });

  let content = "";
  let usage: ProviderUsage | null = null;
  let requestId: string | null = null;
  for await (const chunk of stream as AsyncIterable<Record<string, unknown>>) {
    const delta = getString((chunk as Record<string, unknown>).text);
    if (delta) {
      content += delta;
      await onDelta(delta);
    }

    if (!usage) {
      usage = extractGeminiUsage(chunk);
    }

    requestId ??= extractGeminiRequestId(chunk);
  }

  return finalizeProviderResponse(content, estimate, usage, requestId);
}

async function streamTextResponse(responseText: string, onDelta: (chunk: string) => Promise<void> | void) {
  const chunks = responseText.match(/.{1,72}(\s|$)/g) ?? [responseText];
  let streamed = "";
  for (const chunk of chunks) {
    streamed += chunk;
    await onDelta(chunk);
  }

  return streamed;
}

function finalizeProviderResponse(
  content: string,
  estimate: TokenEstimate,
  usage: ProviderUsage | null,
  requestId: string | null,
) {
  return {
    content,
    requestId,
    usage: {
      actualInputTokens: usage?.inputTokens ?? estimate.estimatedInputTokens,
      actualOutputTokens: usage?.outputTokens ?? Math.ceil(content.length / 4),
      actualTotalTokens:
        usage?.totalTokens ??
        (usage?.inputTokens ?? estimate.estimatedInputTokens) +
          (usage?.outputTokens ?? Math.ceil(content.length / 4)),
    },
  } satisfies ProviderStreamResult;
}

type ProviderStreamResult = {
  content: string;
  requestId: string | null;
  usage: {
    actualInputTokens: number;
    actualOutputTokens: number;
    actualTotalTokens: number;
  } | null;
};

function createMockResponse(request: RuntimeChatRequest) {
  return [
    `Using ${request.modelId} for ${request.workspaceName}.`,
    `I read your request: "${request.prompt.trim()}".`,
    "Recommended next actions:",
    "1. Keep execution cloud-side and within the command policy.",
    "2. Review usage before any long-running build or deploy job.",
    "3. Rehydrate mobile state from durable jobs and notifications after reconnect.",
    request.projectName ? `Current project focus: ${request.projectName}.` : "No project was attached to this turn.",
  ].join(" ");
}

function createProviderFallbackResponse(request: RuntimeChatRequest, credential: ProviderCredentialSelection) {
  return [
    `Provider '${request.providerId}' is not currently available for live use.`,
    credential.source === "mock"
      ? "Flaude is pinned to mock mode in this environment."
      : credential.source === "unavailable"
        ? "No workspace BYOK or environment-managed API key was available."
        : "Flaude preserved the turn in a safe fallback path.",
    `Request preserved: '${request.prompt.trim()}'.`,
  ].join(" ");
}

function resolveRemoteModelId(modelId: string) {
  return modelId.includes("/") ? modelId.split("/").slice(1).join("/") : modelId;
}

function getEnvironmentKey(providerId: ProviderId, config: RuntimeProviderConfig) {
  switch (providerId) {
    case "mock":
      return null;
    case "openai":
      return normalizeSecret(config.openaiApiKey);
    case "anthropic":
      return normalizeSecret(config.anthropicApiKey);
    case "gemini":
      return normalizeSecret(config.googleApiKey);
  }
}

function getLiveProviderAllowlist(config: RuntimeProviderConfig) {
  if (config.liveProviderAllowlist) {
    const configuredAllowlist = config.liveProviderAllowlist.filter(
      (providerId): providerId is Exclude<ProviderId, "mock"> => providerId !== "mock",
    );
    return configuredAllowlist;
  }
  return DEFAULT_LIVE_PROVIDER_ALLOWLIST;
}

function isProviderEnabledForLiveRollout(providerId: ProviderId, config: RuntimeProviderConfig) {
  if (providerId === "mock") {
    return true;
  }
  return getLiveProviderAllowlist(config).includes(providerId);
}

function normalizeSecret(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function getString(value: unknown) {
  return typeof value === "string" ? value : null;
}

type ProviderUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

function extractOpenAIUsage(event: Record<string, unknown>): ProviderUsage | null {
  const response = getRecord(event.response);
  const usage = getRecord(response?.usage ?? event.usage);
  if (!usage) {
    return null;
  }

  const inputTokens = getNumber(usage.input_tokens);
  const outputTokens = getNumber(usage.output_tokens);
  const totalTokens = getNumber(usage.total_tokens);
  if (inputTokens === null && outputTokens === null && totalTokens === null) {
    return null;
  }

  const derivedOutputTokens = outputTokens ?? Math.max((totalTokens ?? 0) - (inputTokens ?? 0), 0);
  const derivedTotalTokens = totalTokens ?? (inputTokens ?? 0) + derivedOutputTokens;

  return {
    inputTokens: inputTokens ?? 0,
    outputTokens: derivedOutputTokens,
    totalTokens: derivedTotalTokens,
  };
}

function extractOpenAIRequestId(event: Record<string, unknown>) {
  const response = getRecord(event.response);
  return getString(response?.id ?? event.response_id ?? event.id);
}

function extractAnthropicUsage(message: unknown): ProviderUsage | null {
  const record = getRecord(message);
  const usage = getRecord(record?.usage);
  if (!usage) {
    return null;
  }

  const inputTokens = getNumber(usage.input_tokens);
  const outputTokens = getNumber(usage.output_tokens);
  if (inputTokens === null && outputTokens === null) {
    return null;
  }

  const input = inputTokens ?? 0;
  const output = outputTokens ?? 0;
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: input + output,
  };
}

function extractAnthropicRequestId(message: unknown) {
  const record = getRecord(message);
  return getString(record?.id ?? record?.message_id);
}

function extractGeminiUsage(chunk: unknown): ProviderUsage | null {
  const record = getRecord(chunk);
  const usage = getRecord(record?.usageMetadata ?? record?.usage_metadata);
  if (!usage) {
    return null;
  }

  const inputTokens =
    getNumber(usage.promptTokenCount) ??
    getNumber(usage.prompt_tokens) ??
    getNumber(usage.inputTokenCount);
  const outputTokens =
    getNumber(usage.candidatesTokenCount) ??
    getNumber(usage.candidates_tokens) ??
    getNumber(usage.outputTokenCount);
  const totalTokens =
    getNumber(usage.totalTokenCount) ?? getNumber(usage.total_tokens) ?? getNumber(usage.totalTokenCount);

  if (inputTokens === null && outputTokens === null && totalTokens === null) {
    return null;
  }

  const input = inputTokens ?? 0;
  const output = outputTokens ?? Math.max((totalTokens ?? 0) - input, 0);
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: totalTokens ?? input + output,
  };
}

function extractGeminiRequestId(chunk: unknown) {
  const record = getRecord(chunk);
  return (
    getString(record?.responseId) ??
    getString(record?.response_id) ??
    getString(getRecord(record?.response)?.id)
  );
}

function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function getNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
