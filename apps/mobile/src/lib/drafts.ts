import AsyncStorage from "@react-native-async-storage/async-storage";

type DraftStorage = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};

type ChatDraft = {
  selectedProviderModel: string | null;
  text: string;
};

type RunDraft = {
  command: string;
  selectedProjectId: string | null;
};

function createChatDraftKey(workspaceId: string) {
  return `flaude.chat-draft.${workspaceId}`;
}

function createRunDraftKey(workspaceId: string) {
  return `flaude.run-draft.${workspaceId}`;
}

async function readDraft<T>(storage: DraftStorage, key: string) {
  const raw = await storage.getItem(key);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    await storage.removeItem(key);
    return null;
  }
}

async function writeDraft(storage: DraftStorage, key: string, value: object | null) {
  if (!value) {
    await storage.removeItem(key);
    return;
  }

  await storage.setItem(key, JSON.stringify(value));
}

export function createDraftStore(storage: DraftStorage = AsyncStorage) {
  return {
    async clearChatDraft(workspaceId: string) {
      await storage.removeItem(createChatDraftKey(workspaceId));
    },
    async clearRunDraft(workspaceId: string) {
      await storage.removeItem(createRunDraftKey(workspaceId));
    },
    async readChatDraft(workspaceId: string) {
      return readDraft<ChatDraft>(storage, createChatDraftKey(workspaceId));
    },
    async readRunDraft(workspaceId: string) {
      return readDraft<RunDraft>(storage, createRunDraftKey(workspaceId));
    },
    async saveChatDraft(workspaceId: string, draft: ChatDraft) {
      const hasText = draft.text.trim().length > 0;
      const hasModel = Boolean(draft.selectedProviderModel);
      await writeDraft(storage, createChatDraftKey(workspaceId), hasText || hasModel ? draft : null);
    },
    async saveRunDraft(workspaceId: string, draft: RunDraft) {
      const hasCommand = draft.command.trim().length > 0;
      const hasProject = Boolean(draft.selectedProjectId);
      await writeDraft(storage, createRunDraftKey(workspaceId), hasCommand || hasProject ? draft : null);
    },
  };
}

export const draftStore = createDraftStore();
