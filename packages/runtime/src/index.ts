import type { ChatMessage, ProviderId, ProviderModel } from "@flaude/contracts";

export type RuntimeProviderConfig = {
  openaiApiKey?: string;
  anthropicApiKey?: string;
  googleApiKey?: string;
  forceMock?: boolean;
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
  prompt: string;
  history: ChatMessage[];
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
  };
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

const COST_RATES_PER_1K_TOKENS_CENTS: Record<string, number> = {
  "mock/ship-fast": 1,
  "openai/gpt-5.4": 8,
  "anthropic/claude-sonnet": 7,
  "google/gemini-2.5-pro": 5,
};

export function getModelCatalog(config: RuntimeProviderConfig = {}) {
  return MODEL_CATALOG.map((model) => {
    if (model.providerId === "mock") {
      return model;
    }

    const configured = isProviderConfigured(model.providerId, config);
    return {
      ...model,
      status: configured ? model.status : "disabled",
      platformManagedSupported: configured,
    } satisfies ProviderModel;
  });
}

export function isProviderConfigured(providerId: ProviderId, config: RuntimeProviderConfig) {
  if (config.forceMock) {
    return providerId === "mock";
  }

  switch (providerId) {
    case "mock":
      return true;
    case "openai":
      return Boolean(config.openaiApiKey);
    case "anthropic":
      return Boolean(config.anthropicApiKey);
    case "gemini":
      return Boolean(config.googleApiKey);
  }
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

export function compactConversation(messages: ChatMessage[], limit = 10) {
  const keep = messages.slice(-limit);
  const summaryNeeded = messages.length > limit;
  return {
    summaryNeeded,
    messages: keep,
    summary: summaryNeeded
      ? `Compacted ${messages.length - limit} older messages to keep current intent, active constraints, and recent tool results.`
      : null,
  };
}

export function buildRuntimePrompt(request: RuntimeChatRequest) {
  const compacted = compactConversation(request.history);
  const historyBlock = compacted.messages
    .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
    .join("\n\n");

  return [
    "You are Flaude, a mobile-first AI workspace assistant.",
    `Workspace: ${request.workspaceName}`,
    request.projectName ? `Project: ${request.projectName}` : null,
    compacted.summary ? `Context summary: ${compacted.summary}` : null,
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
): Promise<RuntimeChatResult> {
  const prompt = buildRuntimePrompt(request);
  const estimate = estimateTokens([prompt]);
  const catalog = getModelCatalog(config);
  const model = catalog.find(
    (entry) => entry.providerId === request.providerId && entry.modelId === request.modelId,
  );

  if (!model) {
    throw createRuntimeError("provider_schema_mismatch", "Selected model is not in the provider catalog.");
  }

  if (request.providerId !== "mock" && !isProviderConfigured(request.providerId, config)) {
    throw createRuntimeError(
      "provider_unavailable",
      `Provider '${request.providerId}' is not configured for this environment.`,
    );
  }

  const responseText =
    request.providerId === "mock" || config.forceMock
      ? createMockResponse(request)
      : createPassThroughPlaceholderResponse(request);

  const chunks = responseText.match(/.{1,72}(\s|$)/g) ?? [responseText];
  let streamed = "";
  for (const chunk of chunks) {
    streamed += chunk;
    await onDelta(chunk);
  }

  const actualOutputTokens = Math.ceil(streamed.length / 4);
  const actualInputTokens = estimate.estimatedInputTokens;
  const actualTotalTokens = actualInputTokens + actualOutputTokens;
  const ratePer1k = COST_RATES_PER_1K_TOKENS_CENTS[model.modelId] ?? 3;
  const estimatedCostCents = Math.ceil((estimate.estimatedTotalTokens / 1000) * ratePer1k);
  const actualCostCents = Math.ceil((actualTotalTokens / 1000) * ratePer1k);

  return {
    content: streamed.trim(),
    usage: {
      estimatedInputTokens: estimate.estimatedInputTokens,
      actualInputTokens,
      actualOutputTokens,
      actualTotalTokens,
      estimatedCostCents,
      actualCostCents,
    },
  };
}

export function createRuntimeError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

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

function createPassThroughPlaceholderResponse(request: RuntimeChatRequest) {
  return [
    `Provider '${request.providerId}' is wired through the capability layer,`,
    "but real remote invocation is still gated behind environment configuration and adapter hardening.",
    `For this MVP run, Flaude preserved your intent for '${request.prompt.trim()}' and returned a safe placeholder instead of risking an untracked provider call.`,
  ].join(" ");
}
