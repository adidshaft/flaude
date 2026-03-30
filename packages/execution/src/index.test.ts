import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ProjectFile } from "@flaude/contracts";
import {
  buildStaticPreview,
  cleanupExecutionWorkspace,
  createAllowlistExecutionPolicy,
  createDenyAllExecutionPolicy,
  createDeployArtifact,
  executeSandboxCommand,
  materializeProjectWorkspace,
} from "./index";

const tempRoots: string[] = [];

afterEach(async () => {
  while (tempRoots.length) {
    const root = tempRoots.pop();
    if (root) {
      await rm(root, { recursive: true, force: true });
    }
  }
});

async function makeTempRoot() {
  const root = await mkdtemp(join(tmpdir(), "flaude-execution-"));
  tempRoots.push(root);
  return root;
}

describe("@flaude/execution", () => {
  it("rejects files that escape the execution workspace", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };
    const files: ProjectFile[] = [
      {
        content: "escape",
        id: "file_escape",
        path: "../escape.txt",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    await expect(materializeProjectWorkspace(config, "job_escape", files)).rejects.toMatchObject({
      code: "policy_blocked",
    });
  });

  it("writes a run manifest and tears down the ephemeral workspace after command execution", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root, maxWallTimeMs: 10_000 };
    const files: ProjectFile[] = [
      {
        content: "<html><body>Hello</body></html>",
        id: "file_1",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    const result = await executeSandboxCommand(
      config,
      {
        command: "echo hello",
        executionPolicy: createDenyAllExecutionPolicy("user_command_default"),
        files,
        jobId: "job_echo",
        project: null,
        workspaceId: "workspace_1",
      },
      async () => {},
    );

    expect(result.exitCode).toBe(0);
    expect(result.cleanupStatus).toBe("completed");
    expect(result.cleanupError).toBeNull();
    expect(result.manifestPath).toContain(join("runs", "job_echo", "manifest.json"));
    await expect(stat(join(root, "runs", "job_echo", "workspace"))).rejects.toThrow();

    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      adapterKind: string;
      cleanupStatus: string;
      executionPolicy: { egress: { mode: string } };
      status: string;
      workspaceId: string;
    };
    expect(manifest.adapterKind).toBe("local_process");
    expect(manifest.executionPolicy.egress.mode).toBe("deny_all");
    expect(manifest.status).toBe("succeeded");
    expect(manifest.cleanupStatus).toBe("completed");
    expect(manifest.workspaceId).toBe("workspace_1");
  });

  it("rejects allowlist egress on the local process runner", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };

    await expect(
      executeSandboxCommand(
        config,
        {
          command: "echo hello",
          executionPolicy: createAllowlistExecutionPolicy(["registry.npmjs.org"], "package_install"),
          files: [],
          jobId: "job_allowlist",
          project: null,
          workspaceId: "workspace_1",
        },
        async () => {},
      ),
    ).rejects.toMatchObject({
      code: "network_unavailable",
    });
  });

  it("honors cancel checks for running commands", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root, maxWallTimeMs: 10_000 };

    const result = await executeSandboxCommand(
      config,
      {
        command: 'node -e "setTimeout(() => {}, 5000)"',
        executionPolicy: createDenyAllExecutionPolicy("user_command_default"),
        files: [],
        jobId: "job_cancel",
        project: null,
        workspaceId: "workspace_1",
      },
      async () => {},
      () => true,
    );

    expect(result.canceled).toBe(true);
    expect(result.exitCode).not.toBe(0);

    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      status: string;
    };
    expect(manifest.status).toBe("canceled");
  });

  it("writes artifact manifests for previews and deploys", async () => {
    const root = await makeTempRoot();
    const config = { storageRoot: root };
    const project = {
      createdAt: new Date().toISOString(),
      id: "project_1",
      name: "Preview",
      previewUrl: null,
      type: "website",
      workspaceId: "workspace_1",
    } as const;
    const files: ProjectFile[] = [
      {
        content: "<!doctype html><html><body>Preview</body></html>",
        id: "file_preview",
        path: "index.html",
        projectId: "project_1",
        updatedAt: new Date().toISOString(),
      },
    ];

    const build = await buildStaticPreview(
      config,
      "workspace_1",
      "job_preview",
      project,
      files,
      async () => {},
    );

    expect(build.fileCount).toBe(1);
    expect(build.manifestPath).toContain("artifact-manifest.json");

    const manifest = JSON.parse(await readFile(build.manifestPath, "utf8")) as {
      artifactKind: string;
      sourceDigest: string;
      workspaceId: string;
    };
    expect(manifest.artifactKind).toBe("preview");
    expect(manifest.workspaceId).toBe("workspace_1");
    expect(manifest.sourceDigest).toBe(build.sourceDigest);

    const deploy = await createDeployArtifact(config, "workspace_1", "job_preview", build.buildDirectory, project);
    const deployManifest = JSON.parse(await readFile(deploy.manifestPath, "utf8")) as {
      artifactKind: string;
      relativePath: string;
      workspaceId: string;
    };
    expect(deployManifest.artifactKind).toBe("deploy");
    expect(deployManifest.relativePath).toContain("deploys");
    expect(deployManifest.workspaceId).toBe("workspace_1");

    await cleanupExecutionWorkspace(config, "job_preview");
  });
});
