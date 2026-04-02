import { describe, expect, it } from "vitest";
import {
  createAiDisclosureStore,
  getAiDisclosureDetail,
  getAiDisclosurePills,
  getAiDisclosureTitle,
  isAiDisclosureRequired,
} from "./ai-disclosure";

function createMemoryStorage() {
  const values = new Map<string, string>();

  return {
    async getItem(key: string) {
      return values.get(key) ?? null;
    },
    async removeItem(key: string) {
      values.delete(key);
    },
    async setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

describe("AI disclosure helpers", () => {
  it("only requires disclosure for live external providers", () => {
    expect(
      isAiDisclosureRequired({
        providerId: "mock",
        requestPath: "mock",
      }),
    ).toBe(false);

    expect(
      isAiDisclosureRequired({
        providerId: "openai",
        requestPath: "live",
      }),
    ).toBe(true);
  });

  it("builds provider-aware disclosure copy", () => {
    const target = {
      credentialSource: "workspace_byok" as const,
      modelId: "openai/gpt-5.4",
      modelLabel: "OpenAI GPT-5.4",
      providerId: "openai",
      providerLabel: "OpenAI",
      requestPath: "live" as const,
      threadLabel: "Launch planning",
      workspaceId: "workspace_1",
    };

    expect(getAiDisclosureTitle(target)).toBe("Before sending to OpenAI");
    expect(getAiDisclosureDetail(target)).toContain("Launch planning");
    expect(getAiDisclosureDetail(target)).toContain("workspace key");
    expect(getAiDisclosurePills(target)).toEqual(["OpenAI", "OpenAI GPT-5.4", "Workspace key"]);
  });

  it("persists provider acknowledgements by workspace and provider", async () => {
    const store = createAiDisclosureStore(createMemoryStorage());
    const target = {
      credentialSource: "environment_managed" as const,
      modelId: "anthropic/claude-sonnet-4.5",
      modelLabel: "Claude Sonnet 4.5",
      providerId: "anthropic",
      providerLabel: "Anthropic",
      requestPath: "live" as const,
      threadLabel: "Dense QA",
      workspaceId: "workspace_1",
    };

    await expect(store.hasAcknowledged("workspace_1", "anthropic")).resolves.toBe(false);
    await store.acknowledge(target);

    await expect(store.hasAcknowledged("workspace_1", "anthropic")).resolves.toBe(true);
    await expect(store.hasAcknowledged("workspace_1", "openai")).resolves.toBe(false);
    await expect(store.hasAcknowledged("workspace_2", "anthropic")).resolves.toBe(false);
    await expect(store.read("workspace_1", "anthropic")).resolves.toMatchObject({
      modelLabel: "Claude Sonnet 4.5",
      providerLabel: "Anthropic",
      requestPath: "live",
      threadLabel: "Dense QA",
      workspaceId: "workspace_1",
    });
  });
});
