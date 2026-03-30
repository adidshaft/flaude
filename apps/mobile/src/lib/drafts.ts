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

export type ProjectDraft = {
  fileDrafts: Record<string, string>;
  selectedPath: string | null;
};

function createChatDraftKey(workspaceId: string) {
  return `flaude.chat-draft.${workspaceId}`;
}

function createRunDraftKey(workspaceId: string) {
  return `flaude.run-draft.${workspaceId}`;
}

function createProjectDraftKey(workspaceId: string, projectId: string) {
  return `flaude.project-draft.${workspaceId}.${projectId}`;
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

export function normalizeProjectDraft(draft: ProjectDraft | null) {
  if (!draft) {
    return null;
  }

  const fileDrafts = Object.fromEntries(
    Object.entries(draft.fileDrafts).filter(
      ([path, value]) => path.trim().length > 0 && typeof value === "string",
    ),
  );
  const selectedPath = draft.selectedPath?.trim() || null;

  if (!selectedPath && Object.keys(fileDrafts).length === 0) {
    return null;
  }

  return {
    fileDrafts,
    selectedPath,
  } satisfies ProjectDraft;
}

export function projectDraftsEqual(left: ProjectDraft | null, right: ProjectDraft | null) {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }

  if (left.selectedPath !== right.selectedPath) {
    return false;
  }

  const leftEntries = Object.entries(left.fileDrafts).sort(([leftPath], [rightPath]) =>
    leftPath.localeCompare(rightPath),
  );
  const rightEntries = Object.entries(right.fileDrafts).sort(([leftPath], [rightPath]) =>
    leftPath.localeCompare(rightPath),
  );

  if (leftEntries.length !== rightEntries.length) {
    return false;
  }

  return leftEntries.every(
    ([path, value], index) =>
      path === rightEntries[index]?.[0] && value === rightEntries[index]?.[1],
  );
}

export function createDraftStore(storage: DraftStorage = AsyncStorage) {
  return {
    async clearChatDraft(workspaceId: string) {
      await storage.removeItem(createChatDraftKey(workspaceId));
    },
    async clearProjectDraft(workspaceId: string, projectId: string) {
      await storage.removeItem(createProjectDraftKey(workspaceId, projectId));
    },
    async clearRunDraft(workspaceId: string) {
      await storage.removeItem(createRunDraftKey(workspaceId));
    },
    async readChatDraft(workspaceId: string) {
      return readDraft<ChatDraft>(storage, createChatDraftKey(workspaceId));
    },
    async readProjectDraft(workspaceId: string, projectId: string) {
      const draft = await readDraft<ProjectDraft>(
        storage,
        createProjectDraftKey(workspaceId, projectId),
      );

      return normalizeProjectDraft(draft);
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
    async saveProjectDraft(workspaceId: string, projectId: string, draft: ProjectDraft | null) {
      await writeDraft(
        storage,
        createProjectDraftKey(workspaceId, projectId),
        normalizeProjectDraft(draft),
      );
    },
  };
}

export const draftStore = createDraftStore();
