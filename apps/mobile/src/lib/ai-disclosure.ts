import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ApiAiDisclosureAcknowledgement } from "./api";
import { api } from "./api";
import { getProviderDisplayName } from "./provider-readiness";

const DISCLOSURE_STORAGE_KEY = "flaude.ai-disclosure.v1";

export type AiDisclosureTarget = {
  credentialSource: "environment_managed" | "workspace_byok" | "mock" | "unavailable";
  modelId: string;
  modelLabel: string;
  providerId: string;
  providerLabel: string;
  requestPath: "disabled" | "live" | "mock";
  threadLabel: string;
  workspaceId: string;
};

type PersistedAiDisclosureEntry = {
  acknowledgedAt: string;
  credentialSource: AiDisclosureTarget["credentialSource"];
  modelId: string;
  modelLabel: string;
  providerId: string;
  providerLabel: string;
  requestPath: AiDisclosureTarget["requestPath"];
  threadLabel: string;
  workspaceId: string;
};

type DisclosureStorage = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};

type DisclosureApiClient = {
  acknowledge: (target: AiDisclosureTarget) => Promise<ApiAiDisclosureAcknowledgement>;
  list: (workspaceId: string) => Promise<ApiAiDisclosureAcknowledgement[]>;
};

function normalizeValue(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

function buildDisclosureKey(workspaceId: string, providerId: string) {
  return `${workspaceId}::${providerId}`;
}

async function readDisclosureMap(storage: DisclosureStorage) {
  const raw = await storage.getItem(DISCLOSURE_STORAGE_KEY);
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, PersistedAiDisclosureEntry>;
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    await storage.removeItem(DISCLOSURE_STORAGE_KEY);
    return {};
  }
}

async function writeDisclosureMap(
  storage: DisclosureStorage,
  value: Record<string, PersistedAiDisclosureEntry>,
) {
  await storage.setItem(DISCLOSURE_STORAGE_KEY, JSON.stringify(value));
}

function toPersistedEntry(
  value:
    | PersistedAiDisclosureEntry
    | ApiAiDisclosureAcknowledgement
    | (Pick<AiDisclosureTarget, "credentialSource" | "modelId" | "modelLabel" | "providerId" | "requestPath" | "workspaceId"> &
        Partial<Pick<AiDisclosureTarget, "providerLabel" | "threadLabel">> & {
          acknowledgedAt?: string;
        }),
): PersistedAiDisclosureEntry {
  return {
    acknowledgedAt: value.acknowledgedAt ?? new Date().toISOString(),
    credentialSource: value.credentialSource,
    modelId: value.modelId,
    modelLabel: value.modelLabel,
    providerId: value.providerId,
    providerLabel:
      normalizeValue("providerLabel" in value ? value.providerLabel : null) ??
      getProviderDisplayName(value.providerId as Parameters<typeof getProviderDisplayName>[0]),
    requestPath: value.requestPath,
    threadLabel: normalizeValue("threadLabel" in value ? value.threadLabel : null) ?? "this thread",
    workspaceId: value.workspaceId,
  };
}

function createDefaultApiClient(): DisclosureApiClient {
  return {
    acknowledge: async (target) =>
      (
        await api.acknowledgeAiDisclosure(target.workspaceId, {
          credentialSource: target.credentialSource,
          modelId: target.modelId,
          modelLabel: target.modelLabel,
          providerId: target.providerId,
          providerLabel: getAiDisclosureProviderLabel(target),
          requestPath: target.requestPath,
          threadLabel: getAiDisclosureThreadLabel(target),
        })
      ).acknowledgement,
    list: async (workspaceId) => (await api.fetchAiDisclosureAcknowledgements(workspaceId)).acknowledgements,
  };
}

export function isAiDisclosureRequired(target: Pick<AiDisclosureTarget, "providerId" | "requestPath">) {
  return target.providerId !== "mock" && target.requestPath === "live";
}

export function getAiDisclosureProviderLabel(target: Pick<AiDisclosureTarget, "providerId" | "providerLabel">) {
  return (
    normalizeValue(target.providerLabel) ??
    getProviderDisplayName(target.providerId as Parameters<typeof getProviderDisplayName>[0])
  );
}

export function getAiDisclosureThreadLabel(target: Pick<AiDisclosureTarget, "threadLabel">) {
  return normalizeValue(target.threadLabel) ?? "this thread";
}

export function getAiDisclosureTitle(target: AiDisclosureTarget) {
  return `Before sending to ${getAiDisclosureProviderLabel(target)}`;
}

export function getAiDisclosureDetail(target: AiDisclosureTarget) {
  const providerLabel = getAiDisclosureProviderLabel(target);
  const threadLabel = getAiDisclosureThreadLabel(target);
  const credentialLabel =
    target.credentialSource === "workspace_byok"
      ? "your workspace key"
      : target.credentialSource === "environment_managed"
        ? "platform-managed credentials"
        : "the current provider path";

  return `Flaude will send the next message and the context needed to answer it to ${providerLabel} for ${threadLabel}. This live path uses ${credentialLabel}, so the provider receives prompt data before the reply comes back.`;
}

export function getAiDisclosurePills(target: AiDisclosureTarget) {
  return [
    getAiDisclosureProviderLabel(target),
    target.modelLabel,
    target.credentialSource === "workspace_byok"
      ? "Workspace key"
      : target.credentialSource === "environment_managed"
        ? "Platform key"
        : "Live path",
  ];
}

export function createAiDisclosureStore(
  storage: DisclosureStorage = AsyncStorage,
  client: DisclosureApiClient | null = createDefaultApiClient(),
) {
  const syncedWorkspaces = new Map<string, Promise<void>>();
  const hydratedWorkspaces = new Set<string>();

  async function mergeWorkspaceAcknowledgements(workspaceId: string) {
    if (!client) {
      return;
    }
    const map = await readDisclosureMap(storage);
    const acknowledgements = await client.list(workspaceId);
    for (const acknowledgement of acknowledgements) {
      map[buildDisclosureKey(acknowledgement.workspaceId, acknowledgement.providerId)] = toPersistedEntry(acknowledgement);
    }
    await writeDisclosureMap(storage, map);
  }

  async function syncWorkspace(workspaceId: string) {
    if (hydratedWorkspaces.has(workspaceId)) {
      return;
    }

    const inFlight = syncedWorkspaces.get(workspaceId);
    if (inFlight) {
      return inFlight;
    }

    const syncPromise = mergeWorkspaceAcknowledgements(workspaceId)
      .then(() => {
        hydratedWorkspaces.add(workspaceId);
      })
      .finally(() => {
        syncedWorkspaces.delete(workspaceId);
      });
    syncedWorkspaces.set(workspaceId, syncPromise);
    return syncPromise;
  }

  return {
    async acknowledge(target: AiDisclosureTarget) {
      const map = await readDisclosureMap(storage);
      map[buildDisclosureKey(target.workspaceId, target.providerId)] = client
        ? toPersistedEntry(await client.acknowledge(target))
        : toPersistedEntry({
            ...target,
            acknowledgedAt: new Date().toISOString(),
            providerLabel: getAiDisclosureProviderLabel(target),
            threadLabel: getAiDisclosureThreadLabel(target),
          });
      await writeDisclosureMap(storage, map);
      hydratedWorkspaces.add(target.workspaceId);
    },
    async hasAcknowledged(workspaceId: string, providerId: string) {
      const map = await readDisclosureMap(storage);
      const cached = map[buildDisclosureKey(workspaceId, providerId)];
      if (cached) {
        return true;
      }

      try {
        await syncWorkspace(workspaceId);
        const syncedMap = await readDisclosureMap(storage);
        return Boolean(syncedMap[buildDisclosureKey(workspaceId, providerId)]);
      } catch {
        return false;
      }
    },
    async read(workspaceId: string, providerId: string) {
      const map = await readDisclosureMap(storage);
      const cached = map[buildDisclosureKey(workspaceId, providerId)];
      if (cached) {
        return cached;
      }

      try {
        await syncWorkspace(workspaceId);
        const syncedMap = await readDisclosureMap(storage);
        return syncedMap[buildDisclosureKey(workspaceId, providerId)] ?? null;
      } catch {
        return null;
      }
    },
  };
}

export const aiDisclosureStore = createAiDisclosureStore();
