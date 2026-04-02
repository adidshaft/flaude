import { describe, expect, it } from "vitest";
import {
  appendContextSnippet,
  buildAddContextOptions,
  getCompactModelLabel,
  getConversationModeRuntimeTruth,
  getModelMetadataLine,
} from "./chat-controls";

describe("chat control helpers", () => {
  it("describes model metadata compactly", () => {
    const provider = {
      byokSupported: true,
      capabilities: {
        imagesIn: true,
        imagesOut: false,
        maxInputTokens: 400_000,
        maxOutputTokens: 128_000,
        streaming: true,
        structuredOutput: true,
        toolUse: "native" as const,
      },
      costTier: "high" as const,
      credentialSource: "workspace_byok" as const,
      label: "OpenAI GPT-5.4",
      modelId: "openai/gpt-5.4",
      platformManagedSupported: true,
      providerId: "openai" as const,
      readiness: {
        available: true,
        configured: true,
        credentialSource: "workspace_byok" as const,
        environmentManagedAvailable: false,
        liveCallable: true,
        providerId: "openai" as const,
        requestPath: "live" as const,
        rolloutEnabled: true,
        reasonCode: "workspace_byok_ready" as const,
        runtimeMode: "live" as const,
        summary: "Ready",
        workspaceByokAvailable: true,
      },
      status: "beta" as const,
    };

    expect(getCompactModelLabel(provider)).toBe("GPT-5.4");
    expect(getModelMetadataLine(provider)).toBe("Expensive · Deeper · Ready now · Live path");
  });

  it("keeps runtime truth explicit for conversation modes", () => {
    expect(getConversationModeRuntimeTruth("planning")).toContain("not a provider-native reasoning control");
    expect(getConversationModeRuntimeTruth("fast")).toContain("not a provider-native low-latency switch");
  });

  it("gates add-context options honestly", () => {
    const options = buildAddContextOptions({
      jobs: [],
      linkedTerminalSessions: [],
      selectedChatSession: null,
      selectedProject: null,
    });

    expect(options.find((option) => option.id === "media")?.disabled).toBe(true);
    expect(options.find((option) => option.id === "mentions")?.disabled).toBe(true);
    expect(options.find((option) => option.id === "workflows")?.disabled).toBe(true);
  });

  it("prefers the most relevant linked terminal when assembling mention context", () => {
    const result = appendContextSnippet("Investigate this", "mentions", {
      jobs: [],
      linkedTerminalSessions: [
        {
          createdAt: "2026-04-01T00:00:00.000Z",
          currentJobId: null,
          id: "terminal_idle",
          lastCommandAt: null,
          projectId: "project_1",
          status: "idle",
          title: "Idle lane",
          updatedAt: "2026-04-01T00:00:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          createdAt: "2026-04-01T00:05:00.000Z",
          currentJobId: null,
          id: "terminal_running",
          lastCommandAt: null,
          projectId: "project_1",
          status: "running",
          title: "Running lane",
          updatedAt: "2026-04-01T00:10:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
      selectedChatSession: null,
      selectedProject: null,
    });

    expect(result).toContain("Linked CLI context: Running lane (running).");
    expect(result).not.toContain("Idle lane");
  });

  it("appends truthful context snippets to the draft", () => {
    const result = appendContextSnippet("Investigate this", "mentions", {
      jobs: [],
      linkedTerminalSessions: [
        {
          createdAt: "2026-04-01T00:00:00.000Z",
          currentJobId: null,
          id: "terminal_1",
          lastCommandAt: null,
          projectId: "project_1",
          status: "running",
          title: "CLI lane",
          updatedAt: "2026-04-01T00:00:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
      selectedChatSession: {
        conversationMode: "planning",
        createdAt: "2026-04-01T00:00:00.000Z",
        id: "chat_1",
        modelId: "openai/gpt-5.4",
        projectId: "project_1",
        providerId: "openai",
        title: "Current thread",
        updatedAt: "2026-04-01T00:00:00.000Z",
        workspaceId: "workspace_1",
      },
      selectedProject: {
        createdAt: "2026-04-01T00:00:00.000Z",
        id: "project_1",
        name: "Mobile shell",
        previewUrl: null,
        type: "mobile-app",
        workspaceId: "workspace_1",
      },
    });

    expect(result).toContain("Project context: Mobile shell (mobile-app).");
    expect(result).toContain("Thread context: Current thread.");
    expect(result).toContain("Linked CLI context: CLI lane (running).");
  });
});
