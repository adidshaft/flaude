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

  it("persists project drafts by workspace and project", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_4", "project_1", {
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
      },
      selectedPath: "src/index.ts",
    });

    await expect(drafts.readProjectDraft("ws_4", "project_1")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
      },
      selectedPath: "src/index.ts",
    });
  });

  it("keeps empty-string file drafts because clearing a file is a valid local edit", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_4", "project_1", {
      fileDrafts: {
        "src/index.ts": "",
      },
      selectedPath: "src/index.ts",
    });

    await expect(drafts.readProjectDraft("ws_4", "project_1")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "",
      },
      selectedPath: "src/index.ts",
    });
  });

  it("drops empty project drafts to avoid stale editor restores", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_5", "project_2", {
      fileDrafts: {},
      selectedPath: null,
    });

    await expect(drafts.readProjectDraft("ws_5", "project_2")).resolves.toBeNull();
  });

  it("normalizes selected project paths before restoring", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_6", "project_3", {
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
        "   ": "ignored",
      },
      selectedPath: " src/index.ts ",
    });

    await expect(drafts.readProjectDraft("ws_6", "project_3")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
      },
      selectedPath: "src/index.ts",
    });
  });

  it("sanitizes malformed project draft values on restore", async () => {
    const storage = createMemoryStorage();
    await storage.setItem(
      "flaude.project-draft.ws_7.project_4",
      JSON.stringify({
        fileDrafts: {
          "src/index.ts": "console.log('safe')",
          "src/bad.ts": 42,
        },
        selectedPath: "   ",
      }),
    );
    const drafts = createDraftStore(storage);

    await expect(drafts.readProjectDraft("ws_7", "project_4")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "console.log('safe')",
      },
      selectedPath: null,
    });
  });
});
