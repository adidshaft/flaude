import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createArtifactStore } from "./index";

const createdRoots: string[] = [];

afterEach(async () => {
  await Promise.all(createdRoots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

describe("@flaude/storage", () => {
  it("copies and reads artifacts in local mode", async () => {
    const root = await mkdtemp(join(tmpdir(), "flaude-storage-"));
    createdRoots.push(root);
    const sourcePath = join(root, "source.txt");
    await writeFile(sourcePath, "hello", "utf8");

    const store = createArtifactStore({
      localRoot: join(root, "objects"),
      mode: "local",
    });

    const artifact = await store.putFile("workspace/job/index.txt", sourcePath, "text/plain");
    expect(artifact.locator).toBe("local://workspace/job/index.txt");
    expect(artifact.sizeBytes).toBe(5);

    const content = await store.read(artifact.locator);
    expect(content.toString("utf8")).toBe("hello");
  });
});
