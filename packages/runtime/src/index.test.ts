import { beforeEach, describe, expect, it, vi } from "vitest";

const openaiMock = vi.hoisted(() => ({
  responsesCreate: vi.fn(),
}));

const anthropicMock = vi.hoisted(() => ({
  messagesStream: vi.fn(),
}));

const geminiMock = vi.hoisted(() => ({
  generateContentStream: vi.fn(),
}));

vi.mock("openai", () => ({
  default: vi.fn().mockImplementation(() => ({
    responses: {
      create: openaiMock.responsesCreate,
    },
  })),
}));

vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      stream: anthropicMock.messagesStream,
    },
  })),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: vi.fn().mockImplementation(() => ({
    models: {
      generateContentStream: geminiMock.generateContentStream,
    },
  })),
}));

import {
  PRICING_VERSION,
  buildConversationHistorySummary,
  buildRuntimePrompt,
  getModelCatalog,
  getConversationModeHistoryLimit,
  getConversationModeSummaryLookback,
  getProviderCredentialSummary,
  getProviderReadiness,
  getRuntimeMode,
  resolveProviderCredential,
  estimateBuildUsage,
  estimateChatRequestUsage,
  estimateDeployUsage,
  estimateTerminalCommandUsage,
  streamChatResponse,
  calculateContextBudget,
  estimateTokens,
} from "./index";

function asyncIterable<T>(items: T[]) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const item of items) {
        yield item;
      }
    },
  };
}

beforeEach(() => {
  openaiMock.responsesCreate.mockReset();
  anthropicMock.messagesStream.mockReset();
  geminiMock.generateContentStream.mockReset();
});

describe("runtime helpers", () => {
  it("calculates a conservative usable context", () => {
    const budget = calculateContextBudget({
      modelLimit: 200_000,
      reservedOutput: 20_000,
      retrievalBudget: 5_000,
      systemPromptBudget: 4_000,
      toolSchemaBudget: 3_000,
    });

    expect(budget.usableContext).toBeLessThan(200_000);
    expect(budget.safetyMargin).toBeGreaterThan(0);
  });

  it("estimates token usage from text length", () => {
    const estimate = estimateTokens(["hello world"]);
    expect(estimate.estimatedInputTokens).toBeGreaterThan(0);
    expect(estimate.estimatedTotalTokens).toBeGreaterThan(estimate.estimatedInputTokens);
  });

  it("uses one versioned pricing model for chat and execution surfaces", () => {
    const chat = estimateChatRequestUsage({
      conversationMode: "planning",
      history: [],
      modelId: "openai/gpt-5.4",
      projectName: null,
      prompt: "Design a safer run flow.",
      providerId: "openai",
      workspaceName: "Workspace",
    });
    const terminal = estimateTerminalCommandUsage("git status");
    const build = estimateBuildUsage([
      {
        content: "<html><body>Preview</body></html>",
        id: "file_1",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ]);
    const deploy = estimateDeployUsage([
      {
        content: "<html><body>Preview</body></html>",
        id: "file_1",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ]);

    expect(chat.pricingVersion).toBe(PRICING_VERSION);
    expect(chat.meterKind).toBe("chat_tokens");
    expect(chat.estimatedCostCents).toBeGreaterThan(0);
    expect(terminal).toMatchObject({
      billingBasis: "execution_measured",
      estimateCostCents: 2,
      meterKind: "terminal_wall_time",
      pricingVersion: PRICING_VERSION,
    });
    expect(build).toMatchObject({
      billingBasis: "internal_fixed",
      estimateCostCents: 12,
      meterKind: "build_static_preview",
      pricingVersion: PRICING_VERSION,
    });
    expect(deploy).toMatchObject({
      billingBasis: "internal_fixed",
      estimateCostCents: 25,
      meterKind: "deploy_artifact",
      pricingVersion: PRICING_VERSION,
    });
  });

  it("changes prompt and token estimate posture by conversation mode", () => {
    const fastPrompt = buildRuntimePrompt({
      conversationMode: "fast",
      history: [{ content: "Old note", role: "assistant" }],
      modelId: "mock/ship-fast",
      projectName: "Workspace shell",
      prompt: "Fix the tap issue.",
      providerId: "mock",
      workspaceName: "Workspace",
    });
    const planningPrompt = buildRuntimePrompt({
      conversationMode: "planning",
      history: [{ content: "Old note", role: "assistant" }],
      modelId: "mock/ship-fast",
      projectName: "Workspace shell",
      prompt: "Fix the tap issue.",
      providerId: "mock",
      workspaceName: "Workspace",
    });
    const fast = estimateChatRequestUsage({
      conversationMode: "fast",
      history: [{ content: "Old note", role: "assistant" }],
      modelId: "mock/ship-fast",
      projectName: "Workspace shell",
      prompt: "Fix the tap issue.",
      providerId: "mock",
      workspaceName: "Workspace",
    });
    const planning = estimateChatRequestUsage({
      conversationMode: "planning",
      history: [{ content: "Old note", role: "assistant" }],
      modelId: "mock/ship-fast",
      projectName: "Workspace shell",
      prompt: "Fix the tap issue.",
      providerId: "mock",
      workspaceName: "Workspace",
    });

    expect(fastPrompt).toContain("Conversation mode: Fast.");
    expect(planningPrompt).toContain("Conversation mode: Planning.");
    expect(fast.estimate.estimatedOutputTokens).toBeLessThan(planning.estimate.estimatedOutputTokens);
  });

  it("summarizes compacted conversation history explicitly", () => {
    expect(buildConversationHistorySummary(0)).toBeNull();
    expect(buildConversationHistorySummary(5)).toContain("Compacted 5 older messages");
    expect(getConversationModeHistoryLimit("fast")).toBe(8);
    expect(getConversationModeHistoryLimit("planning")).toBe(14);
    expect(getConversationModeSummaryLookback("fast")).toBe(4);
    expect(getConversationModeSummaryLookback("planning")).toBe(6);
  });

  it("includes recent omitted snippets when summarizing a compacted history window", () => {
    expect(
      buildConversationHistorySummary([
        { content: "Earlier assistant note with    extra spacing and a longer explanation that should trim", role: "assistant" },
        { content: "Earlier user request", role: "user" },
        { content: "Older follow-up with more detail", role: "assistant" },
        { content: "Most recent omitted request that should still be represented", role: "user" },
      ]),
    ).toContain("Recent omitted context:");
  });

  it("uses an injected history summary when the caller already windowed history", () => {
    const prompt = buildRuntimePrompt({
      conversationMode: "planning",
      history: [
        { content: "Recent assistant note", role: "assistant" },
        { content: "Recent user request", role: "user" },
      ],
      historySummary: "Compacted 6 older messages to keep current intent, active constraints, and recent tool results.",
      modelId: "mock/ship-fast",
      projectName: "Workspace shell",
      prompt: "Refine the recovery path.",
      providerId: "mock",
      workspaceName: "Workspace",
    });

    expect(prompt).toContain("Context summary: Compacted 6 older messages");
    expect(prompt).toContain("Recent assistant note");
    expect(prompt).toContain("Recent user request");
  });

  it("prefers workspace BYOK over environment keys", () => {
    const credential = resolveProviderCredential(
      "openai",
      { openaiApiKey: "env-openai-key" },
      { workspaceProviderKey: "workspace-openai-key" },
    );

    expect(credential.source).toBe("workspace_byok");
    expect(credential.apiKey).toBe("workspace-openai-key");
    expect(getProviderCredentialSummary("openai", { openaiApiKey: "env-openai-key" }, { workspaceProviderKey: "workspace-openai-key" })).toEqual({
      configured: true,
      providerId: "openai",
      source: "workspace_byok",
    });
  });

  it("enables catalog entries when workspace BYOK is supplied", () => {
    const models = getModelCatalog({}, { workspaceProviderKey: "workspace-openai-key" });
    expect(models.find((model) => model.providerId === "openai")?.status).toBe("beta");
  });

  it("reports provider readiness reasons and request path", () => {
    expect(getRuntimeMode({ forceMock: true })).toBe("mock");
    expect(
      getProviderReadiness(
        "openai",
        { forceMock: true, openaiApiKey: "env-openai-key" },
        { workspaceProviderKey: "workspace-openai-key" },
      ),
    ).toMatchObject({
      available: false,
      liveCallable: false,
      reasonCode: "workspace_key_configured_but_mock_mode",
      requestPath: "disabled",
      runtimeMode: "mock",
      workspaceByokAvailable: true,
    });
    expect(getProviderReadiness("gemini", { googleApiKey: "env-gemini-key" })).toMatchObject({
      available: false,
      liveCallable: false,
      reasonCode: "rollout_disabled",
      requestPath: "disabled",
      rolloutEnabled: false,
      runtimeMode: "live",
    });
    expect(
      getProviderReadiness("openai", {
        liveProviderAllowlist: ["openai"],
        openaiApiKey: "env-openai-key",
      }),
    ).toMatchObject({
      available: true,
      liveCallable: true,
      reasonCode: "environment_ready",
      requestPath: "live",
      rolloutEnabled: true,
      runtimeMode: "live",
    });
    expect(getProviderReadiness("mock", { forceMock: true })).toMatchObject({
      available: true,
      liveCallable: false,
      reasonCode: "mock_provider",
      requestPath: "mock",
    });
  });

  it("preserves credential source visibility when mock mode disables live calls", () => {
    const credential = resolveProviderCredential(
      "openai",
      { forceMock: true, openaiApiKey: "env-openai-key" },
      { workspaceProviderKey: "workspace-openai-key" },
    );

    expect(credential.source).toBe("workspace_byok");
    expect(credential.configured).toBe(false);
  });

  it("falls back safely when live keys are absent", async () => {
    const deltas: string[] = [];
    const result = await streamChatResponse(
      {
        history: [],
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        prompt: "Design a safe flow.",
        projectName: null,
        workspaceName: "Workspace",
      },
      {},
      (chunk) => {
        deltas.push(chunk);
      },
    );

    expect(result.content).toContain("No workspace BYOK or environment-managed API key was available.");
    expect(deltas.join("")).toContain("No workspace BYOK or environment-managed API key was available.");
  });

  it("streams OpenAI responses when an API key is configured", async () => {
    openaiMock.responsesCreate.mockResolvedValue(
      asyncIterable([
        { delta: "Hello ", type: "response.output_text.delta" },
        { delta: "world", type: "response.output_text.delta" },
        {
          response: {
            id: "resp_openai_123",
            usage: {
              input_tokens: 12,
              output_tokens: 2,
              total_tokens: 14,
            },
          },
          type: "response.completed",
        },
      ]),
    );

    const chunks: string[] = [];
    const result = await streamChatResponse(
      {
        history: [],
        modelId: "openai/gpt-5.4",
        providerId: "openai",
        prompt: "Hello there",
        projectName: null,
        workspaceName: "Workspace",
      },
      { openaiApiKey: "sk-openai" },
      (chunk) => {
        chunks.push(chunk);
      },
    );

    expect(result.content).toBe("Hello world");
    expect(chunks).toEqual(["Hello ", "world"]);
    expect(result.usage.actualInputTokens).toBe(12);
    expect(openaiMock.responsesCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gpt-5.4",
        stream: true,
      }),
    );
  });

  it("streams Anthropic responses when an API key is configured", async () => {
    let textHandler: ((text: string) => void) | null = null;
    anthropicMock.messagesStream.mockImplementation(() => ({
      finalMessage: async () => {
        textHandler?.("Part one ");
        textHandler?.("Part two");
        return {
          id: "msg_anthropic_456",
          usage: {
            input_tokens: 9,
            output_tokens: 3,
          },
        };
      },
      on: (event: string, handler: (text: string) => void) => {
        if (event === "text") {
          textHandler = handler;
        }
      },
    }));

    const chunks: string[] = [];
    const result = await streamChatResponse(
      {
        history: [],
        modelId: "anthropic/claude-sonnet",
        providerId: "anthropic",
        prompt: "Summarize this.",
        projectName: null,
        workspaceName: "Workspace",
      },
      { anthropicApiKey: "sk-anthropic" },
      (chunk) => {
        chunks.push(chunk);
      },
    );

    expect(result.content).toBe("Part one Part two");
    expect(chunks).toEqual(["Part one ", "Part two"]);
    expect(result.usage.actualInputTokens).toBe(9);
    expect(result.usage.providerRequestId).toBe("msg_anthropic_456");
    expect(anthropicMock.messagesStream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "claude-sonnet",
        max_tokens: expect.any(Number),
      }),
    );
  });

  it("streams Gemini responses when an API key is configured", async () => {
    geminiMock.generateContentStream.mockResolvedValue(
      asyncIterable([
        {
          responseId: "gemini_response_789",
          text: "Gem",
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 },
        },
        { text: "ini" },
      ]),
    );

    const chunks: string[] = [];
    const result = await streamChatResponse(
      {
        history: [],
        modelId: "google/gemini-2.5-pro",
        providerId: "gemini",
        prompt: "Explain the plan.",
        projectName: null,
        workspaceName: "Workspace",
      },
      { googleApiKey: "sk-gemini" },
      (chunk) => {
        chunks.push(chunk);
      },
    );

    expect(result.content).toBe("Gemini");
    expect(chunks).toEqual(["Gem", "ini"]);
    expect(result.usage.actualInputTokens).toBe(10);
    expect(result.usage.providerRequestId).toBe("gemini_response_789");
    expect(geminiMock.generateContentStream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-2.5-pro",
      }),
    );
  });
});
