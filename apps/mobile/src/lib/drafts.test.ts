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
      selectedConversationMode: "planning",
      selectedProviderModel: "openai::gpt-5",
      text: "Resume the mobile shell task",
    }, {
      chatSessionId: "chat_1",
      projectId: "project_1",
    });

    await expect(
      drafts.readChatDraft("ws_1", {
        chatSessionId: "chat_1",
        projectId: "project_1",
      }),
    ).resolves.toEqual({
      selectedConversationMode: "planning",
      selectedProviderModel: "openai::gpt-5",
      text: "Resume the mobile shell task",
    });
  });

  it("falls back from a thread draft to the project draft before using the legacy workspace draft", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveChatDraft("ws_1", {
      selectedConversationMode: "fast",
      selectedProviderModel: "openai::gpt-5",
      text: "Project draft",
    }, {
      projectId: "project_1",
    });

    await expect(
      drafts.readChatDraft("ws_1", {
        chatSessionId: "chat_missing",
        projectId: "project_1",
      }),
    ).resolves.toEqual({
      selectedConversationMode: "fast",
      selectedProviderModel: "openai::gpt-5",
      text: "Project draft",
    });
  });

  it("clears malformed chat drafts instead of throwing", async () => {
    const storage = createMemoryStorage();
    await storage.setItem("flaude.chat-draft.ws_2", "{not-json");
    const drafts = createDraftStore(storage);

    await expect(drafts.readChatDraft("ws_2")).resolves.toBeNull();
    await expect(storage.getItem("flaude.chat-draft.ws_2")).resolves.toBeNull();
  });

  it("defaults older chat drafts to planning mode", async () => {
    const storage = createMemoryStorage();
    await storage.setItem(
      "flaude.chat-draft.ws_8.project_1.chat_1",
      JSON.stringify({
        selectedProviderModel: "mock::mock/ship-fast",
        text: "Older draft",
      }),
    );
    const drafts = createDraftStore(storage);

    await expect(
      drafts.readChatDraft("ws_8", {
        chatSessionId: "chat_1",
        projectId: "project_1",
      }),
    ).resolves.toEqual({
      selectedConversationMode: "planning",
      selectedProviderModel: "mock::mock/ship-fast",
      text: "Older draft",
    });
  });

  it("keeps thread-local model and mode even when the draft text is empty", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveChatDraft(
      "ws_9",
      {
        selectedConversationMode: "fast",
        selectedProviderModel: "openai::gpt-5",
        text: "   ",
      },
      {
        chatSessionId: "chat_1",
        projectId: "project_1",
      },
    );

    await expect(
      drafts.readChatDraft("ws_9", {
        chatSessionId: "chat_1",
        projectId: "project_1",
      }),
    ).resolves.toEqual({
      selectedConversationMode: "fast",
      selectedProviderModel: "openai::gpt-5",
      text: "   ",
    });
  });

  it("drops empty run drafts to avoid stale blank state", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveRunDraft(
      "ws_3",
      {
        command: "   ",
        selectedProjectId: null,
      },
      {
        projectId: "project_1",
        terminalSessionId: "terminal_1",
      },
    );

    await expect(
      drafts.readRunDraft("ws_3", {
        projectId: "project_1",
        terminalSessionId: "terminal_1",
      }),
    ).resolves.toBeNull();
  });

  it("falls back from a tab-scoped run draft to the project-scoped one", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveRunDraft(
      "ws_3",
      {
        command: "pnpm test",
        selectedProjectId: "project_1",
      },
      {
        projectId: "project_1",
      },
    );

    await expect(
      drafts.readRunDraft("ws_3", {
        projectId: "project_1",
        terminalSessionId: "terminal_missing",
      }),
    ).resolves.toEqual({
      command: "pnpm test",
      selectedProjectId: "project_1",
    });
  });

  it("persists natural-language run drafts without breaking older command drafts", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveRunDraft(
      "ws_10",
      {
        command: "ls",
        inputMode: "intent",
        intent: "list the files in this folder",
        selectedProjectId: "project_1",
      },
      {
        projectId: "project_1",
        terminalSessionId: "terminal_1",
      },
    );

    await expect(
      drafts.readRunDraft("ws_10", {
        projectId: "project_1",
        terminalSessionId: "terminal_1",
      }),
    ).resolves.toEqual({
      command: "ls",
      inputMode: "intent",
      intent: "list the files in this folder",
      selectedProjectId: "project_1",
    });
  });

  it("persists project drafts by workspace and project", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_4", "project_1", {
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
      },
      recentPaths: ["src/index.ts"],
      selectedPath: "src/index.ts",
    });

    await expect(drafts.readProjectDraft("ws_4", "project_1")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
      },
      recentPaths: ["src/index.ts"],
      selectedPath: "src/index.ts",
    });
  });

  it("keeps empty-string file drafts because clearing a file is a valid local edit", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_4", "project_1", {
      fileDrafts: {
        "src/index.ts": "",
      },
      recentPaths: ["src/index.ts"],
      selectedPath: "src/index.ts",
    });

    await expect(drafts.readProjectDraft("ws_4", "project_1")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "",
      },
      recentPaths: ["src/index.ts"],
      selectedPath: "src/index.ts",
    });
  });

  it("drops empty project drafts to avoid stale editor restores", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_5", "project_2", {
      fileDrafts: {},
      recentPaths: [],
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
      recentPaths: [" src/index.ts ", "src/index.ts", "src/app.tsx"],
      selectedPath: " src/index.ts ",
    });

    await expect(drafts.readProjectDraft("ws_6", "project_3")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "console.log('hello')",
      },
      recentPaths: ["src/index.ts", "src/app.tsx"],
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
        recentPaths: ["src/index.ts", " ", "src/index.ts", 42],
        selectedPath: "   ",
      }),
    );
    const drafts = createDraftStore(storage);

    await expect(drafts.readProjectDraft("ws_7", "project_4")).resolves.toEqual({
      fileDrafts: {
        "src/index.ts": "console.log('safe')",
      },
      recentPaths: ["src/index.ts"],
      selectedPath: null,
    });
  });

  it("keeps recent project paths even when there is no selected file or unsaved draft yet", async () => {
    const drafts = createDraftStore(createMemoryStorage());

    await drafts.saveProjectDraft("ws_8", "project_5", {
      fileDrafts: {},
      recentPaths: ["src/index.ts", "src/app.tsx"],
      selectedPath: null,
    });

    await expect(drafts.readProjectDraft("ws_8", "project_5")).resolves.toEqual({
      fileDrafts: {},
      recentPaths: ["src/index.ts", "src/app.tsx"],
      selectedPath: null,
    });
  });
});
