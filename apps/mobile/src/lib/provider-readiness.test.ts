import { describe, expect, it } from "vitest";
import {
  getProviderActionLabel,
  getProviderAvailabilityLabel,
  getProviderCapabilityBadges,
  getProviderCapabilitySummary,
  getProviderBillingPostureLabel,
  getProviderContextWindowLabel,
  getProviderCredentialSourceLabel,
  getProviderCredentialPostureLabel,
  getProviderPickerLabel,
  getProviderRequestPathLabel,
  getProviderRolloutLabel,
  getProviderToolUseLabel,
  getProviderVisionLabel,
  getRuntimeModeLabel,
  summarizeProviderCatalog,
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
        rolloutEnabled: true,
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
        rolloutEnabled: true,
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
    expect(
      getProviderRolloutLabel({
        available: false,
        configured: true,
        credentialSource: "environment_managed",
        environmentManagedAvailable: true,
        liveCallable: false,
        providerId: "anthropic",
        rolloutEnabled: false,
        reasonCode: "rollout_disabled",
        requestPath: "disabled",
        runtimeMode: "live",
        summary: "Staged off.",
        workspaceByokAvailable: false,
      }),
    ).toBe("Staged rollout");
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
        rolloutEnabled: true,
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
        rolloutEnabled: true,
        reasonCode: "missing_credentials",
        requestPath: "disabled",
        runtimeMode: "live",
        summary: "No key.",
        workspaceByokAvailable: false,
      },
      status: "disabled",
    } satisfies ApiProviderCatalogEntry;

    expect(getProviderPickerLabel(provider)).toBe("OpenAI · Needs key");
    expect(getProviderCredentialPostureLabel(provider)).toBe("Platform-managed or BYOK");
    expect(getProviderToolUseLabel(provider.capabilities.toolUse)).toBe("Native tools");
    expect(getProviderVisionLabel(provider.capabilities)).toBe("Image input");
    expect(getProviderContextWindowLabel(provider.capabilities)).toBe("400k in · 128k out");
    expect(getProviderCapabilityBadges(provider)).toEqual([
      "Streaming",
      "Native tools",
      "Structured output",
      "Image input",
    ]);
    expect(getProviderCapabilitySummary(provider)).toBe(
      "Streaming · Native tools · Structured output · Image input · 400k in · 128k out",
    );
  });

  it("makes rollout, billing, and credential posture glanceable", () => {
    expect(
      getProviderBillingPostureLabel({
        available: false,
        configured: true,
        credentialSource: "environment_managed",
        environmentManagedAvailable: true,
        liveCallable: false,
        providerId: "anthropic",
        rolloutEnabled: false,
        reasonCode: "rollout_disabled",
        requestPath: "disabled",
        runtimeMode: "live",
        summary: "Staged off.",
        workspaceByokAvailable: false,
      }),
    ).toBe("Staged off. No live provider spend.");

    expect(
      summarizeProviderCatalog([
        {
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
          credentialSource: "environment_managed",
          label: "Claude",
          modelId: "anthropic/claude",
          platformManagedSupported: true,
          providerId: "anthropic",
          readiness: {
            available: true,
            configured: true,
            credentialSource: "environment_managed",
            environmentManagedAvailable: true,
            liveCallable: true,
            providerId: "anthropic",
            rolloutEnabled: true,
            reasonCode: "environment_ready",
            requestPath: "live",
            runtimeMode: "live",
            summary: "Ready.",
            workspaceByokAvailable: false,
          },
          status: "enabled",
        },
        {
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
          credentialSource: "workspace_byok",
          label: "Gemini",
          modelId: "gemini/2.5",
          platformManagedSupported: false,
          providerId: "gemini",
          readiness: {
            available: false,
            configured: true,
            credentialSource: "workspace_byok",
            environmentManagedAvailable: false,
            liveCallable: false,
            providerId: "gemini",
            rolloutEnabled: false,
            reasonCode: "rollout_disabled",
            requestPath: "disabled",
            runtimeMode: "live",
            summary: "Staged off.",
            workspaceByokAvailable: true,
          },
          status: "beta",
        },
      ]),
    ).toEqual({
      byokOnly: 1,
      callableNow: 1,
      credentialReady: 2,
      stagedOff: 1,
    });
  });
});
