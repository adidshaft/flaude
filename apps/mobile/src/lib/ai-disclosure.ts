import AsyncStorage from "@react-native-async-storage/async-storage";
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

export function createAiDisclosureStore(storage: DisclosureStorage = AsyncStorage) {
  return {
    async acknowledge(target: AiDisclosureTarget) {
      const map = await readDisclosureMap(storage);
      map[buildDisclosureKey(target.workspaceId, target.providerId)] = {
        acknowledgedAt: new Date().toISOString(),
        credentialSource: target.credentialSource,
        modelId: target.modelId,
        modelLabel: target.modelLabel,
        providerId: target.providerId,
        providerLabel: getAiDisclosureProviderLabel(target),
        requestPath: target.requestPath,
        threadLabel: getAiDisclosureThreadLabel(target),
        workspaceId: target.workspaceId,
      };
      await writeDisclosureMap(storage, map);
    },
    async hasAcknowledged(workspaceId: string, providerId: string) {
      const map = await readDisclosureMap(storage);
      return Boolean(map[buildDisclosureKey(workspaceId, providerId)]);
    },
    async read(workspaceId: string, providerId: string) {
      const map = await readDisclosureMap(storage);
      return map[buildDisclosureKey(workspaceId, providerId)] ?? null;
    },
  };
}

export const aiDisclosureStore = createAiDisclosureStore();
