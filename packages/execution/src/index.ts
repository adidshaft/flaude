import { spawn } from "node:child_process";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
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
  exitCode: number;
  timedOut: boolean;
  truncated: boolean;
  workingDirectory: string;
};

export type BuildResult = {
  buildDirectory: string;
  entryFile: string;
  bytes: number;
};

export type DeployResult = {
  relativePath: string;
  absolutePath: string;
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
    const target = join(workspaceDir, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content, "utf8");
  }

  return workspaceDir;
}

export async function executeSandboxCommand(
  config: ExecutionConfig,
  input: SandboxRunInput,
  onLog: (line: string) => Promise<void> | void,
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
  const [command, ...args] = tokenizeCommand(input.command);
  if (!command) {
    throw Object.assign(new Error("Command missing executable."), { code: "policy_blocked" });
  }

  let totalBytes = 0;
  let truncated = false;
  let timedOut = false;

  const child = spawn(command, args, {
    cwd: workingDirectory,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: workingDirectory,
      NODE_ENV: "production",
      FLAUDE_ALLOWED_EGRESS: "none",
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

  const exitCode = await new Promise<number>((resolvePromise, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolvePromise(code ?? 1));
  }).finally(() => {
    clearTimeout(timeout);
  });

  return {
    exitCode,
    timedOut,
    truncated,
    workingDirectory,
  };
}

export async function buildStaticPreview(
  config: ExecutionConfig,
  jobId: string,
  project: Project | null,
  files: ProjectFile[],
  onLog: (line: string) => Promise<void> | void,
): Promise<BuildResult> {
  const resolved = getConfig(config);
  const buildDirectory = join(resolved.storageRoot, "artifacts", jobId, "preview");
  await rm(buildDirectory, { recursive: true, force: true });
  await mkdir(buildDirectory, { recursive: true });

  for (const file of files) {
    const target = join(buildDirectory, file.path);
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
  await onLog(`Built static preview artifact at ${entryFile}`);
  return { buildDirectory, entryFile, bytes };
}

export async function createDeployArtifact(
  config: ExecutionConfig,
  jobId: string,
  buildDirectory: string,
) {
  const resolved = getConfig(config);
  const deployDirectory = join(resolved.storageRoot, "deploys", jobId);
  await rm(deployDirectory, { recursive: true, force: true });
  await mkdir(deployDirectory, { recursive: true });

  const indexHtml = await readFile(join(buildDirectory, "index.html"), "utf8");
  const deployIndex = join(deployDirectory, "index.html");
  await writeFile(deployIndex, indexHtml, "utf8");

  return {
    relativePath: join("deploys", jobId, "index.html"),
    absolutePath: deployIndex,
  } satisfies DeployResult;
}
