import { describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  createNonce: vi.fn((prefix: string) => `${prefix}_nonce_${Math.random().toString(16).slice(2, 8)}`),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(),
    removeItem: vi.fn(),
    setItem: vi.fn(),
  },
}));

import { createRetryIntentStore } from "./retry-intents";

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

describe("retry intent store", () => {
  it("reuses the same key for the same scope and fingerprint", async () => {
    const store = createRetryIntentStore(createMemoryStorage());

    const first = await store.getOrCreate("terminal_command:workspace_1:session_1", "pnpm test", "terminal_command");
    const second = await store.getOrCreate("terminal_command:workspace_1:session_1", "pnpm test", "terminal_command");

    expect(second.key).toBe(first.key);
  });

  it("rotates the key when the fingerprint changes", async () => {
    const store = createRetryIntentStore(createMemoryStorage());

    const first = await store.getOrCreate("build:workspace_1:project_1", "project_1", "build");
    const second = await store.getOrCreate("build:workspace_1:project_1", "project_1:rerun", "build");

    expect(second.key).not.toBe(first.key);
  });

  it("allows a fresh key after the scope is cleared", async () => {
    const store = createRetryIntentStore(createMemoryStorage());

    const first = await store.getOrCreate("deploy:workspace_1:project_1", "project_1", "deploy");
    await store.clear("deploy:workspace_1:project_1");
    const second = await store.getOrCreate("deploy:workspace_1:project_1", "project_1", "deploy");

    expect(second.key).not.toBe(first.key);
  });

  it("drops expired intents before reuse", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-02T00:00:00.000Z"));
    const store = createRetryIntentStore(createMemoryStorage());

    const first = await store.getOrCreate("cli_intent:workspace_1:project_1", "add tests", "cli_intent");
    vi.setSystemTime(new Date("2026-04-02T00:25:00.000Z"));
    const second = await store.getOrCreate("cli_intent:workspace_1:project_1", "add tests", "cli_intent");

    expect(second.key).not.toBe(first.key);
    vi.useRealTimers();
  });
});
