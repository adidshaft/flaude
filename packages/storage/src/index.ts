import { Storage } from "@google-cloud/storage";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export type ArtifactStoreConfig =
  | {
      mode?: "local";
      localRoot: string;
    }
  | {
      mode: "gcs";
      bucket: string;
      prefix?: string;
      projectId?: string;
      localRoot?: string;
    };

export type StoredArtifact = {
  contentType: string;
  key: string;
  locator: string;
  sizeBytes: number;
};

export type ArtifactStore = {
  putFile: (key: string, sourcePath: string, contentType: string) => Promise<StoredArtifact>;
  read: (locator: string) => Promise<Buffer>;
};

function isGcsArtifactStoreConfig(
  config: ArtifactStoreConfig,
): config is Extract<ArtifactStoreConfig, { mode: "gcs" }> {
  return config.mode === "gcs";
}

function normalizeKey(key: string) {
  return key.replace(/^\/+/, "").replace(/\\/g, "/");
}

function buildLocalLocator(key: string) {
  return `local://${normalizeKey(key)}`;
}

function parseLocalLocator(locator: string) {
  if (!locator.startsWith("local://")) {
    throw new Error(`Unsupported local artifact locator '${locator}'.`);
  }

  return locator.slice("local://".length);
}

function buildGcsLocator(bucket: string, key: string) {
  return `gcs://${bucket}/${normalizeKey(key)}`;
}

function parseGcsLocator(locator: string) {
  const match = /^gcs:\/\/([^/]+)\/(.+)$/.exec(locator);
  if (!match) {
    throw new Error(`Unsupported GCS artifact locator '${locator}'.`);
  }

  return {
    bucket: match[1] ?? "",
    key: match[2] ?? "",
  };
}

export function createArtifactStore(config: ArtifactStoreConfig): ArtifactStore {
  if (!isGcsArtifactStoreConfig(config)) {
    const localRoot = resolve(config.localRoot);

    return {
      async putFile(key, sourcePath, contentType) {
        const normalizedKey = normalizeKey(key);
        const destination = join(localRoot, normalizedKey);
        await mkdir(dirname(destination), { recursive: true });
        await copyFile(sourcePath, destination);
        const content = await readFile(destination);
        return {
          contentType,
          key: normalizedKey,
          locator: buildLocalLocator(normalizedKey),
          sizeBytes: content.byteLength,
        };
      },
      async read(locator) {
        const key = parseLocalLocator(locator);
        return readFile(join(localRoot, key));
      },
    };
  }

  const storage = new Storage({
    projectId: config.projectId,
  });
  const bucket = storage.bucket(config.bucket);
  const prefix = config.prefix ? normalizeKey(config.prefix) : "";

  return {
    async putFile(key, sourcePath, contentType) {
      const normalizedKey = prefix ? `${prefix}/${normalizeKey(key)}` : normalizeKey(key);
      const file = bucket.file(normalizedKey);
      await file.save(await readFile(sourcePath), {
        contentType,
        resumable: false,
        validation: "crc32c",
      });
      const [metadata] = await file.getMetadata();
      return {
        contentType,
        key: normalizedKey,
        locator: buildGcsLocator(config.bucket, normalizedKey),
        sizeBytes: Number(metadata.size ?? 0),
      };
    },
    async read(locator) {
      const target = parseGcsLocator(locator);
      const [content] = await storage.bucket(target.bucket).file(target.key).download();
      return content;
    },
  };
}
