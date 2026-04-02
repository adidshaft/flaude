import AsyncStorage from "@react-native-async-storage/async-storage";
import { createNonce } from "./api";

const RETRY_INTENTS_STORAGE_KEY = "flaude.retry-intents.v1";
const RETRY_INTENT_TTL_MS = 20 * 60_000;

export type RetryIntentRecord = {
  createdAt: string;
  fingerprint: string;
  key: string;
  scope: string;
};

type RetryIntentStorage = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};

function isFresh(record: RetryIntentRecord, now = Date.now()) {
  const createdAt = Date.parse(record.createdAt);
  return Number.isFinite(createdAt) && now - createdAt <= RETRY_INTENT_TTL_MS;
}

async function readIntentMap(storage: RetryIntentStorage) {
  const raw = await storage.getItem(RETRY_INTENTS_STORAGE_KEY);
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, RetryIntentRecord>;
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    await storage.removeItem(RETRY_INTENTS_STORAGE_KEY);
    return {};
  }
}

async function writeIntentMap(storage: RetryIntentStorage, map: Record<string, RetryIntentRecord>) {
  if (Object.keys(map).length === 0) {
    await storage.removeItem(RETRY_INTENTS_STORAGE_KEY);
    return;
  }

  await storage.setItem(RETRY_INTENTS_STORAGE_KEY, JSON.stringify(map));
}

export function createRetryIntentStore(storage: RetryIntentStorage = AsyncStorage) {
  async function pruneExpired(map: Record<string, RetryIntentRecord>) {
    const nextEntries = Object.entries(map).filter(([, record]) => isFresh(record));
    if (nextEntries.length === Object.keys(map).length) {
      return map;
    }

    const nextMap = Object.fromEntries(nextEntries);
    await writeIntentMap(storage, nextMap);
    return nextMap;
  }

  return {
    async clear(scope: string) {
      const map = await readIntentMap(storage);
      if (!map[scope]) {
        return;
      }

      const nextMap = { ...map };
      delete nextMap[scope];
      await writeIntentMap(storage, nextMap);
    },
    async getOrCreate(scope: string, fingerprint: string, prefix: string) {
      const map = await pruneExpired(await readIntentMap(storage));
      const current = map[scope];
      if (current && current.fingerprint === fingerprint) {
        return current;
      }

      const nextRecord: RetryIntentRecord = {
        createdAt: new Date().toISOString(),
        fingerprint,
        key: createNonce(prefix),
        scope,
      };
      const nextMap = {
        ...map,
        [scope]: nextRecord,
      };
      await writeIntentMap(storage, nextMap);
      return nextRecord;
    },
  };
}

export const retryIntentStore = createRetryIntentStore();
