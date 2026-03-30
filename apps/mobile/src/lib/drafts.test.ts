import { describe, expect, it } from "vitest";
import { createDraftStore } from "./drafts";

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

describe("draft storage helpers", () => {
  it("persists and restores chat drafts by workspace", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveChatDraft("ws_1", {
      selectedProviderModel: "openai::gpt-5",
      text: "Resume the mobile shell task",
    });

    await expect(drafts.readChatDraft("ws_1")).resolves.toEqual({
      selectedProviderModel: "openai::gpt-5",
      text: "Resume the mobile shell task",
    });
  });

  it("clears malformed chat drafts instead of throwing", async () => {
    const storage = createMemoryStorage();
    await storage.setItem("flaude.chat-draft.ws_2", "{not-json");
    const drafts = createDraftStore(storage);

    await expect(drafts.readChatDraft("ws_2")).resolves.toBeNull();
    await expect(storage.getItem("flaude.chat-draft.ws_2")).resolves.toBeNull();
  });

  it("drops empty run drafts to avoid stale blank state", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveRunDraft("ws_3", {
      command: "   ",
      selectedProjectId: null,
    });

    await expect(drafts.readRunDraft("ws_3")).resolves.toBeNull();
  });
});
