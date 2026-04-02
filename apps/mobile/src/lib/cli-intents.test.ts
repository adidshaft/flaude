import { describe, expect, it } from "vitest";
import {
  buildCliCommandSuggestionPrompt,
  getCliComposerHelperText,
  getCliComposerPlaceholder,
  parseCliCommandSuggestion,
  selectNaturalLanguageProvider,
} from "./cli-intents";

describe("cli intent helpers", () => {
  it("builds a constrained command-suggestion prompt", () => {
    const prompt = buildCliCommandSuggestionPrompt("list the files in this folder");

    expect(prompt).toContain("strict JSON only");
    expect(prompt).toContain("do not claim you executed anything");
    expect(prompt).toContain("list the files in this folder");
  });

  it("parses strict JSON suggestions", () => {
    expect(
      parseCliCommandSuggestion('{"command":"ls","rationale":"Lists the current directory.","risk":"safe"}'),
    ).toEqual({
      command: "ls",
      rationale: "Lists the current directory.",
      risk: "safe",
    });
  });

  it("parses fenced JSON suggestions", () => {
    expect(
      parseCliCommandSuggestion('```json\n{"command":"find . -maxdepth 2 -type f","rationale":"Shows nearby files without editing anything.","risk":"review"}\n```'),
    ).toEqual({
      command: "find . -maxdepth 2 -type f",
      rationale: "Shows nearby files without editing anything.",
      risk: "review",
    });
  });

  it("falls back to a blocked suggestion when the model does not return JSON", () => {
    expect(parseCliCommandSuggestion("I need more detail before I can suggest a command.")).toEqual({
      command: "",
      rationale: "I need more detail before I can suggest a command.",
      risk: "blocked",
    });
  });

  it("selects the first live callable provider for natural-language mode", () => {
    const provider = selectNaturalLanguageProvider([
      {
        byokSupported: true,
        capabilities: {
          imagesIn: false,
          imagesOut: false,
          maxInputTokens: 1000,
          maxOutputTokens: 1000,
          streaming: true,
          structuredOutput: true,
          toolUse: "none",
        },
        costTier: "low",
        credentialSource: "mock",
        label: "Mock",
        modelId: "mock/ship-fast",
        platformManagedSupported: false,
        providerId: "mock",
        readiness: {
          available: true,
          configured: true,
          credentialSource: "mock",
          environmentManagedAvailable: false,
          liveCallable: false,
          providerId: "mock",
          reasonCode: "mock_provider",
          requestPath: "mock",
          rolloutEnabled: true,
          runtimeMode: "mock",
          summary: "Mock only",
          workspaceByokAvailable: false,
        },
        status: "enabled",
      },
      {
        byokSupported: true,
        capabilities: {
          imagesIn: false,
          imagesOut: false,
          maxInputTokens: 1000,
          maxOutputTokens: 1000,
          streaming: true,
          structuredOutput: true,
          toolUse: "native",
        },
        costTier: "medium",
        credentialSource: "workspace_byok",
        label: "GPT-5.4 Mini",
        modelId: "gpt-5.4-mini",
        platformManagedSupported: true,
        providerId: "openai",
        readiness: {
          available: true,
          configured: true,
          credentialSource: "workspace_byok",
          environmentManagedAvailable: false,
          liveCallable: true,
          providerId: "openai",
          reasonCode: "workspace_byok_ready",
          requestPath: "live",
          rolloutEnabled: true,
          runtimeMode: "live",
          summary: "Ready now",
          workspaceByokAvailable: true,
        },
        status: "enabled",
      },
    ]);

    expect(provider?.providerId).toBe("openai");
    expect(provider?.modelId).toBe("gpt-5.4-mini");
  });

  it("describes the composer helper text for both modes", () => {
    expect(getCliComposerPlaceholder("command")).toBe("Enter command...");
    expect(getCliComposerPlaceholder("intent")).toBe("Describe what you want to do...");
    expect(getCliComposerHelperText("command", null)).toContain("Runs exactly what you type");
    expect(getCliComposerHelperText("intent", null)).toContain("needs a live AI provider");
  });
});
