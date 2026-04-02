import { describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  api: {
    acknowledgeAiDisclosure: vi.fn(),
    fetchAiDisclosureAcknowledgements: vi.fn(),
  },
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(),
    removeItem: vi.fn(),
    setItem: vi.fn(),
  },
}));

import {
  createAiDisclosureStore,
  getAiDisclosureDetail,
  getAiDisclosurePills,
  getAiDisclosureTitle,
  isAiDisclosureRequired,
} from "./ai-disclosure";

type MockAcknowledgement = {
  acknowledgedAt: string;
  credentialSource: "environment_managed" | "workspace_byok" | "mock" | "unavailable";
  firstAcknowledgedAt: string;
  id: string;
  lastDeviceId: string | null;
  modelId: string;
  modelLabel: string;
  providerId: string;
  providerLabel: string;
  requestPath: "disabled" | "live" | "mock";
  threadLabel: string;
  userId: string;
  workspaceId: string;
};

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

function createApiClient() {
  const acknowledgements = new Map<string, MockAcknowledgement>();

  return {
    acknowledge: async (target: {
      credentialSource: "environment_managed" | "workspace_byok" | "mock" | "unavailable";
      modelId: string;
      modelLabel: string;
      providerId: string;
      providerLabel: string;
      requestPath: "disabled" | "live" | "mock";
      threadLabel: string;
      workspaceId: string;
    }) => {
      const key = `${target.workspaceId}::${target.providerId}`;
      const next = {
        acknowledgedAt: "2026-04-02T00:00:00.000Z",
        credentialSource: target.credentialSource,
        firstAcknowledgedAt: acknowledgements.get(key)?.firstAcknowledgedAt ?? "2026-04-02T00:00:00.000Z",
        id: acknowledgements.get(key)?.id ?? `ack_${target.providerId}`,
        lastDeviceId: "device_1",
        modelId: target.modelId,
        modelLabel: target.modelLabel,
        providerId: target.providerId,
        providerLabel: target.providerLabel,
        requestPath: target.requestPath,
        threadLabel: target.threadLabel,
        userId: "user_1",
        workspaceId: target.workspaceId,
      };
      acknowledgements.set(key, next);
      return next;
    },
    list: async (workspaceId: string): Promise<MockAcknowledgement[]> =>
      [...acknowledgements.values()].filter((entry) => entry.workspaceId === workspaceId),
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
    const store = createAiDisclosureStore(createMemoryStorage(), createApiClient());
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

  it("restores server-backed acknowledgements on a fresh local store", async () => {
    const apiClient = createApiClient();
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
    const warmStore = createAiDisclosureStore(createMemoryStorage(), apiClient);
    await warmStore.acknowledge(target);

    const coldStore = createAiDisclosureStore(createMemoryStorage(), apiClient);
    await expect(coldStore.hasAcknowledged("workspace_1", "openai")).resolves.toBe(true);
    await expect(coldStore.read("workspace_1", "openai")).resolves.toMatchObject({
      modelLabel: "OpenAI GPT-5.4",
      providerLabel: "OpenAI",
      threadLabel: "Launch planning",
      workspaceId: "workspace_1",
    });
  });
});
