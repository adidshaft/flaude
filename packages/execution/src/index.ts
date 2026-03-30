import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Project, ProjectFile } from "@flaude/contracts";
import { classifyCommand, defaultWorkspaceLimits, redactSensitiveText } from "@flaude/security";

export type ExecutionConfig = {
  storageRoot: string;
  maxWallTimeMs?: number;
  maxLogBytes?: number;
};

export type SandboxRunInput = {
  workspaceId: string;
  jobId: string;
  command: string;
  project: Project | null;
  files: ProjectFile[];
};

export type SandboxRunResult = {
  canceled: boolean;
  exitCode: number;
  timedOut: boolean;
  truncated: boolean;
  workingDirectory: string;
  manifestPath: string;
  cleanupStatus: "completed" | "failed";
  cleanupError: string | null;
  logBytes: number;
  durationMs: number;
};

export type BuildResult = {
  buildDirectory: string;
  entryFile: string;
  bytes: number;
  fileCount: number;
  manifestPath: string;
  sourceDigest: string;
};

export type DeployResult = {
  relativePath: string;
  absolutePath: string;
  manifestPath: string;
};

export type ExecutionRunManifest = {
  jobId: string;
  workspaceId: string;
  projectId: string | null;
  command: string;
  executable: string;
  createdAt: string;
  finishedAt: string | null;
  status: "running" | "succeeded" | "failed" | "timed_out" | "canceled";
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
  logBytes: number;
  durationMs: number;
  requiresApproval: boolean;
  riskFlags: string[];
  cleanupStatus: "pending" | "completed" | "failed";
  cleanupError: string | null;
  workspaceDir: string;
  fileCount: number;
  sourceDigest: string;
};

export type ArtifactManifest = {
  artifactKind: "preview" | "deploy";
  jobId: string;
  workspaceId: string;
  projectId: string | null;
  projectName: string | null;
  createdAt: string;
  status: "ready";
  entryFile: string;
  fileCount: number;
  sourceDigest: string;
  bytes: number;
  relativePath: string;
  contentType: string;
};

function tokenizeCommand(command: string) {
  return command.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((part) => part.replaceAll('"', "")) ?? [];
}

function getConfig(config: ExecutionConfig) {
  return {
    maxLogBytes: config.maxLogBytes ?? defaultWorkspaceLimits.maxLogBytes,
    maxWallTimeMs: config.maxWallTimeMs ?? defaultWorkspaceLimits.maxWallTimeMs,
    storageRoot: resolve(config.storageRoot),
  };
}

function createExecutionError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

function hashContent(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function fingerprintFiles(files: ProjectFile[]) {
  return hashContent(
    files
      .map((file) => `${file.path}\u0000${file.content.length}\u0000${file.content}`)
      .sort()
      .join("\n"),
  );
}

function safeChildPath(root: string, child: string, label: string) {
  const base = resolve(root);
  const target = resolve(base, child);
  const relation = relative(base, target);

  if (relation === "" || relation.startsWith("..") || isAbsolute(relation)) {
    throw createExecutionError("policy_blocked", `${label} escapes the execution root.`);
  }

  return target;
}

async function writeJsonFile(path: string, payload: unknown) {
  await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function persistRunManifest(path: string, manifest: ExecutionRunManifest) {
  await mkdir(dirname(path), { recursive: true });
  await writeJsonFile(path, manifest);
}

export async function materializeProjectWorkspace(
  config: ExecutionConfig,
  jobId: string,
  files: ProjectFile[],
) {
  const resolved = getConfig(config);
  const workspaceDir = join(resolved.storageRoot, "runs", jobId, "workspace");
  await rm(workspaceDir, { recursive: true, force: true });
  await mkdir(workspaceDir, { recursive: true });

  for (const file of files) {
    const target = safeChildPath(workspaceDir, file.path, `Project file '${file.path}'`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }

  return workspaceDir;
}

export async function cleanupExecutionWorkspace(config: ExecutionConfig, jobId: string) {
  const resolved = getConfig(config);
  const workspaceDir = join(resolved.storageRoot, "runs", jobId, "workspace");
  await rm(workspaceDir, { recursive: true, force: true });
  return { workspaceDir };
}

export async function executeSandboxCommand(
  config: ExecutionConfig,
  input: SandboxRunInput,
  onLog: (line: string) => Promise<void> | void,
  shouldCancel?: () => Promise<boolean> | boolean,
): Promise<SandboxRunResult> {
  const classification = classifyCommand(input.command);
  if (!classification.allowed) {
    throw Object.assign(new Error(classification.reason ?? "Command blocked by policy."), {
      code: "policy_blocked",
      classification,
    });
  }

  const workingDirectory = await materializeProjectWorkspace(config, input.jobId, input.files);
  const resolved = getConfig(config);
  const runDirectory = join(resolved.storageRoot, "runs", input.jobId);
  const manifestPath = join(runDirectory, "manifest.json");
  const [command, ...args] = tokenizeCommand(input.command);
  if (!command) {
    throw createExecutionError("policy_blocked", "Command missing executable.");
  }

  let totalBytes = 0;
  let canceled = false;
  let cancelCheckInFlight = false;
  let truncated = false;
  let timedOut = false;
  const startedAt = Date.now();
  const sourceDigest = fingerprintFiles(input.files);
  const baseManifest: ExecutionRunManifest = {
    cleanupError: null,
    cleanupStatus: "pending",
    command: redactSensitiveText(input.command),
    createdAt: new Date().toISOString(),
    durationMs: 0,
    executable: command,
    exitCode: null,
    fileCount: input.files.length,
    finishedAt: null,
    jobId: input.jobId,
    logBytes: 0,
    projectId: input.project ? input.project.id : null,
    requiresApproval: classification.requiresApproval,
    riskFlags: classification.riskFlags,
    sourceDigest,
    status: "running",
    timedOut: false,
    truncated: false,
    workspaceDir: workingDirectory,
    workspaceId: input.workspaceId,
  };
  await persistRunManifest(manifestPath, baseManifest);

  let exitCode = 1;
  let cleanupError: string | null = null;

  try {
    const child = spawn(command, args, {
      cwd: workingDirectory,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: workingDirectory,
        NODE_ENV: "production",
        FLAUDE_ALLOWED_EGRESS: "none",
        FLAUDE_RUN_ID: input.jobId,
        FLAUDE_RUN_MANIFEST: manifestPath,
        TMPDIR: workingDirectory,
      },
      shell: false,
    });

    const forward = async (chunk: Buffer) => {
      if (truncated) {
        return;
      }

      totalBytes += chunk.byteLength;
      const text = redactSensitiveText(chunk.toString("utf8"));

      if (totalBytes > resolved.maxLogBytes) {
        truncated = true;
        await onLog(`${text}\n[log truncated after ${resolved.maxLogBytes} bytes]`);
        child.kill("SIGTERM");
        return;
      }

      await onLog(text);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      void forward(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      void forward(chunk);
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, resolved.maxWallTimeMs);
    const cancellationInterval = setInterval(() => {
      if (!shouldCancel || cancelCheckInFlight || timedOut || canceled) {
        return;
      }

      cancelCheckInFlight = true;
      void Promise.resolve(shouldCancel())
        .then((result) => {
          if (result) {
            canceled = true;
            child.kill("SIGTERM");
          }
        })
        .finally(() => {
          cancelCheckInFlight = false;
        });
    }, 250);

    try {
      exitCode = await new Promise<number>((resolvePromise, reject) => {
        child.on("error", reject);
        child.on("close", (code) => resolvePromise(code ?? 1));
      });
    } finally {
      clearInterval(cancellationInterval);
      clearTimeout(timeout);
    }
  } catch (error) {
    exitCode = 1;
    const message = error instanceof Error ? error.message : "Sandbox execution failed.";
    cleanupError = message;
    await persistRunManifest(manifestPath, {
      ...baseManifest,
      cleanupError,
      cleanupStatus: "failed",
      durationMs: Date.now() - startedAt,
      exitCode,
      finishedAt: new Date().toISOString(),
      logBytes: totalBytes,
      status: canceled ? "canceled" : "failed",
      timedOut,
      truncated,
    });
    throw error;
  }

  const durationMs = Date.now() - startedAt;
  const finalStatus = canceled ? "canceled" : timedOut ? "timed_out" : exitCode === 0 ? "succeeded" : "failed";

  try {
    await cleanupExecutionWorkspace(config, input.jobId);
  } catch (error) {
    cleanupError = error instanceof Error ? error.message : "Workspace cleanup failed.";
  }

  const finalManifest: ExecutionRunManifest = {
    ...baseManifest,
    cleanupError,
    cleanupStatus: cleanupError ? "failed" : "completed",
    durationMs,
    exitCode,
    finishedAt: new Date().toISOString(),
    logBytes: totalBytes,
    status: finalStatus,
    timedOut,
    truncated,
  };
  await persistRunManifest(manifestPath, finalManifest);

  if (cleanupError) {
    throw createExecutionError("cleanup_failed", cleanupError);
  }

  return {
    cleanupError: null,
    cleanupStatus: "completed",
    durationMs,
    exitCode,
    logBytes: totalBytes,
    manifestPath,
    canceled,
    timedOut,
    truncated,
    workingDirectory,
  };
}

export async function buildStaticPreview(
  config: ExecutionConfig,
  workspaceId: string,
  jobId: string,
  project: Project | null,
  files: ProjectFile[],
  onLog: (line: string) => Promise<void> | void,
): Promise<BuildResult> {
  const resolved = getConfig(config);
  const buildDirectory = join(resolved.storageRoot, "artifacts", jobId, "preview");
  await rm(buildDirectory, { recursive: true, force: true });
  await mkdir(buildDirectory, { recursive: true });
  const sourceDigest = fingerprintFiles(files);

  for (const file of files) {
    const target = safeChildPath(buildDirectory, file.path, `Project file '${file.path}'`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }

  const entryFile = join(buildDirectory, "index.html");
  try {
    await stat(entryFile);
  } catch {
    await writeFile(
      entryFile,
      `<!doctype html><html><body><h1>${project?.name ?? "Flaude Preview"}</h1><p>No index.html found, so Flaude generated a placeholder preview.</p></body></html>`,
      "utf8",
    );
  }

  const bytes = (await stat(entryFile)).size;
  const manifestPath = join(buildDirectory, "artifact-manifest.json");
  const manifest: ArtifactManifest = {
    artifactKind: "preview",
    bytes,
    contentType: "text/html",
    createdAt: new Date().toISOString(),
    entryFile: "index.html",
    fileCount: files.length,
    jobId,
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
    relativePath: join("artifacts", jobId, "preview", "index.html"),
    sourceDigest,
    status: "ready",
    workspaceId,
  };
  await writeJsonFile(manifestPath, manifest);
  await onLog(`Built static preview artifact at ${entryFile}`);
  return { buildDirectory, bytes, entryFile, fileCount: files.length, manifestPath, sourceDigest };
}

export async function createDeployArtifact(
  config: ExecutionConfig,
  workspaceId: string,
  jobId: string,
  buildDirectory: string,
  project: Project | null,
) {
  const resolved = getConfig(config);
  const deployDirectory = join(resolved.storageRoot, "deploys", jobId);
  await rm(deployDirectory, { recursive: true, force: true });
  await mkdir(deployDirectory, { recursive: true });

  const indexHtml = await readFile(join(buildDirectory, "index.html"), "utf8");
  const deployIndex = join(deployDirectory, "index.html");
  await writeFile(deployIndex, indexHtml, "utf8");
  const sourceManifestPath = join(buildDirectory, "artifact-manifest.json");
  let sourceDigest = "unknown";
  let fileCount = 1;
  try {
    const sourceManifest = JSON.parse(await readFile(sourceManifestPath, "utf8")) as Partial<ArtifactManifest>;
    sourceDigest = sourceManifest.sourceDigest ?? sourceDigest;
    fileCount = sourceManifest.fileCount ?? fileCount;
  } catch {
    sourceDigest = hashContent(indexHtml);
  }

  const manifestPath = join(deployDirectory, "artifact-manifest.json");
  const manifest: ArtifactManifest = {
    artifactKind: "deploy",
    bytes: (await stat(deployIndex)).size,
    contentType: "text/html",
    createdAt: new Date().toISOString(),
    entryFile: "index.html",
    fileCount,
    jobId,
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
    relativePath: join("deploys", jobId, "index.html"),
    sourceDigest,
    status: "ready",
    workspaceId,
  };
  await writeJsonFile(manifestPath, manifest);

  return {
    relativePath: join("deploys", jobId, "index.html"),
    absolutePath: deployIndex,
    manifestPath,
  } satisfies DeployResult;
}
