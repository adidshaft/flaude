import { describe, expect, it } from "vitest";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderCredentialSourceLabel,
  getProviderPickerLabel,
  getProviderRequestPathLabel,
  getRuntimeModeLabel,
} from "./provider-readiness";
import type { ApiProviderCatalogEntry } from "./api";

describe("provider readiness helpers", () => {
  it("maps readiness into short mobile labels", () => {
    expect(
      getProviderAvailabilityLabel({
        available: false,
        configured: false,
        credentialSource: "unavailable",
        environmentManagedAvailable: false,
        liveCallable: false,
        providerId: "openai",
        reasonCode: "missing_credentials",
        requestPath: "disabled",
        runtimeMode: "live",
        summary: "No key",
        workspaceByokAvailable: false,
      }),
    ).toBe("Needs key");

    expect(
      getProviderAvailabilityLabel({
        available: false,
        configured: false,
        credentialSource: "workspace_byok",
        environmentManagedAvailable: false,
        liveCallable: false,
        providerId: "openai",
        reasonCode: "workspace_key_configured_but_mock_mode",
        requestPath: "disabled",
        runtimeMode: "mock",
        summary: "Workspace key configured, but mock mode is on.",
        workspaceByokAvailable: true,
      }),
    ).toBe("Mock-only here");
  });

  it("maps runtime and request path into human-readable copy", () => {
    expect(getRuntimeModeLabel("mock")).toBe("Mock-only runtime");
    expect(getProviderRequestPathLabel("live")).toBe("Live path");
    expect(getProviderCredentialSourceLabel("workspace_byok")).toBe("Workspace key");
  });

  it("builds action-oriented guidance for the picker", () => {
    expect(
      getProviderActionLabel({
        available: true,
        configured: true,
        credentialSource: "environment_managed",
        environmentManagedAvailable: true,
        liveCallable: true,
        providerId: "anthropic",
        reasonCode: "environment_ready",
        requestPath: "live",
        runtimeMode: "live",
        summary: "Platform key ready.",
        workspaceByokAvailable: false,
      }),
    ).toContain("Platform-managed credentials");

    const provider = {
      byokSupported: true,
      capabilities: {
        imagesIn: true,
        imagesOut: false,
        maxInputTokens: 400_000,
        maxOutputTokens: 128_000,
        streaming: true,
        structuredOutput: true,
        toolUse: "native",
      },
      costTier: "high",
      credentialSource: "unavailable",
      label: "OpenAI GPT-5.4",
      modelId: "openai/gpt-5.4",
      platformManagedSupported: true,
      providerId: "openai",
      readiness: {
        available: false,
        configured: false,
        credentialSource: "unavailable",
        environmentManagedAvailable: false,
        liveCallable: false,
        providerId: "openai",
        reasonCode: "missing_credentials",
        requestPath: "disabled",
        runtimeMode: "live",
        summary: "No key.",
        workspaceByokAvailable: false,
      },
      status: "disabled",
    } satisfies ApiProviderCatalogEntry;

    expect(getProviderPickerLabel(provider)).toBe("OpenAI · Needs key");
  });
});
