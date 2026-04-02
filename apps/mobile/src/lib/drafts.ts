import AsyncStorage from "@react-native-async-storage/async-storage";

type DraftStorage = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};

type ChatDraft = {
  selectedConversationMode: "planning" | "fast";
  selectedProviderModel: string | null;
  text: string;
};

type RunDraft = {
  command: string;
  inputMode?: "command" | "intent";
  intent?: string;
  selectedProjectId: string | null;
};

export type ProjectDraft = {
  fileDrafts: Record<string, string>;
  recentPaths: string[];
  selectedPath: string | null;
};

type ChatDraftScope = {
  chatSessionId?: string | null;
  projectId?: string | null;
};

type RunDraftScope = {
  projectId?: string | null;
  terminalSessionId?: string | null;
};

function normalizeScopeValue(value: string | null | undefined) {
  return value?.trim() ? value.trim() : "_";
}

function createLegacyChatDraftKey(workspaceId: string) {
  return `flaude.chat-draft.${workspaceId}`;
}

function createChatDraftKey(workspaceId: string, scope: ChatDraftScope = {}) {
  return `flaude.chat-draft.${workspaceId}.${normalizeScopeValue(scope.projectId)}.${normalizeScopeValue(scope.chatSessionId)}`;
}

function createLegacyRunDraftKey(workspaceId: string) {
  return `flaude.run-draft.${workspaceId}`;
}

function createRunDraftKey(workspaceId: string, scope: RunDraftScope = {}) {
  return `flaude.run-draft.${workspaceId}.${normalizeScopeValue(scope.projectId)}.${normalizeScopeValue(scope.terminalSessionId)}`;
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
  const recentPaths = Array.from(
    new Set(
      (draft.recentPaths ?? [])
        .filter((path): path is string => typeof path === "string")
        .map((path) => path.trim())
        .filter((path) => path.length > 0),
    ),
  ).slice(0, 8);
  const selectedPath = draft.selectedPath?.trim() || null;

  if (!selectedPath && Object.keys(fileDrafts).length === 0 && recentPaths.length === 0) {
    return null;
  }

  return {
    fileDrafts,
    recentPaths,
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

  if (left.recentPaths.length !== right.recentPaths.length) {
    return false;
  }

  if (left.recentPaths.some((path, index) => path !== right.recentPaths[index])) {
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
    async clearChatDraft(workspaceId: string, scope: ChatDraftScope = {}) {
      await Promise.all([
        storage.removeItem(createChatDraftKey(workspaceId, scope)),
        scope.chatSessionId || scope.projectId ? Promise.resolve() : storage.removeItem(createLegacyChatDraftKey(workspaceId)),
      ]);
    },
    async clearProjectDraft(workspaceId: string, projectId: string) {
      await storage.removeItem(createProjectDraftKey(workspaceId, projectId));
    },
    async clearRunDraft(workspaceId: string, scope: RunDraftScope = {}) {
      await Promise.all([
        storage.removeItem(createRunDraftKey(workspaceId, scope)),
        scope.projectId || scope.terminalSessionId ? Promise.resolve() : storage.removeItem(createLegacyRunDraftKey(workspaceId)),
      ]);
    },
    async readChatDraft(workspaceId: string, scope: ChatDraftScope = {}) {
      const candidateKeys = [
        createChatDraftKey(workspaceId, scope),
        scope.chatSessionId ? createChatDraftKey(workspaceId, { projectId: scope.projectId }) : null,
        createLegacyChatDraftKey(workspaceId),
      ].filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index);

      for (const key of candidateKeys) {
        const draft = await readDraft<ChatDraft>(storage, key);
        if (draft) {
          return {
            selectedConversationMode: draft.selectedConversationMode === "fast" ? "fast" : "planning",
            selectedProviderModel: draft.selectedProviderModel ?? null,
            text: typeof draft.text === "string" ? draft.text : "",
          } satisfies ChatDraft;
        }
      }

      return null;
    },
    async readProjectDraft(workspaceId: string, projectId: string) {
      const draft = await readDraft<ProjectDraft>(
        storage,
        createProjectDraftKey(workspaceId, projectId),
      );

      return normalizeProjectDraft(draft);
    },
    async readRunDraft(workspaceId: string, scope: RunDraftScope = {}) {
      const candidateKeys = [
        createRunDraftKey(workspaceId, scope),
        scope.terminalSessionId ? createRunDraftKey(workspaceId, { projectId: scope.projectId }) : null,
        createLegacyRunDraftKey(workspaceId),
      ].filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index);

      for (const key of candidateKeys) {
        const draft = await readDraft<RunDraft>(storage, key);
        if (draft) {
          return {
            command: typeof draft.command === "string" ? draft.command : "",
            ...(draft.inputMode === "intent" ? { inputMode: "intent" as const } : {}),
            ...(typeof draft.intent === "string" && draft.intent.length > 0 ? { intent: draft.intent } : {}),
            selectedProjectId: draft.selectedProjectId ?? null,
          } satisfies RunDraft;
        }
      }

      return null;
    },
    async saveChatDraft(workspaceId: string, draft: ChatDraft, scope: ChatDraftScope = {}) {
      const hasText = draft.text.trim().length > 0;
      const hasModel = Boolean(draft.selectedProviderModel);
      const hasConversationMode = draft.selectedConversationMode !== "planning";
      await writeDraft(
        storage,
        createChatDraftKey(workspaceId, scope),
        hasText || hasModel || hasConversationMode ? draft : null,
      );
    },
    async saveRunDraft(workspaceId: string, draft: RunDraft, scope: RunDraftScope = {}) {
      const hasCommand = draft.command.trim().length > 0;
      const hasIntent = (draft.intent?.trim().length ?? 0) > 0;
      const hasProject = Boolean(draft.selectedProjectId);
      const hasIntentMode = draft.inputMode === "intent";
      await writeDraft(
        storage,
        createRunDraftKey(workspaceId, scope),
        hasCommand || hasIntent || hasProject || hasIntentMode ? draft : null,
      );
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
