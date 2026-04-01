import type { ApiJob } from "./api";
import { formatProjectTypeLabel, getProjectArtifactSupport } from "./project-capabilities";

type ProjectLike = {
  previewUrl: string | null;
  type?: string | null;
};

type ProjectArtifact = {
  kind: string;
};

type ProjectFileLike = {
  path: string;
  updatedAt: string;
};

type ProjectLocationModelInput = {
  projectName?: string | null;
  selectedPath?: string | null;
};

function isTerminalStatus(status: string) {
  return ["blocked_by_policy", "canceled", "failed", "succeeded", "timed_out"].includes(status);
}

function getFileName(path: string) {
  const segments = path.split("/");
  return segments[segments.length - 1] ?? path;
}

function getDirectoryFromPath(path: string | null | undefined) {
  if (!path) {
    return "project root";
  }

  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "project root";
}

export function getProjectRelatedJobs(projectId: string | null | undefined, jobs: ApiJob[]) {
  if (!projectId) {
    return [];
  }

  return [...jobs]
    .filter((job) => job.projectId === projectId)
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
}

export function getProjectPreviewState(project: ProjectLike | null, jobs: ApiJob[]) {
  const latestBuildLikeJob = jobs.find((job) => job.type === "build" || job.type === "deploy") ?? null;
  const activeBuildJob = jobs.find((job) => job.type === "build" && !isTerminalStatus(job.status)) ?? null;
  const activeDeployJob = jobs.find((job) => job.type === "deploy" && !isTerminalStatus(job.status)) ?? null;
  const support = getProjectArtifactSupport(project?.type);
  const projectTypeLabel = formatProjectTypeLabel(project?.type);

  if (support.artifactMode === "none") {
    if (latestBuildLikeJob && !isTerminalStatus(latestBuildLikeJob.status)) {
      return {
        detail: `${support.detail} A legacy ${latestBuildLikeJob.type} job is still running under the older artifact policy.`,
        label: "legacy policy job",
        tone: "warning" as const,
      };
    }

    if (project?.previewUrl) {
      return {
        detail: `${support.detail} An older preview is still openable on this device, but new artifact jobs are disabled for ${projectTypeLabel} projects.`,
        label: "legacy preview",
        tone: "primary" as const,
      };
    }

    return {
      detail: support.detail,
      label: "preview unsupported",
      tone: "warning" as const,
    };
  }

  if (support.artifactMode === "package") {
    if (latestBuildLikeJob && !isTerminalStatus(latestBuildLikeJob.status)) {
      return {
        detail:
          latestBuildLikeJob.type === "deploy"
            ? "A deploy package is still being assembled. Reopen Terminal if you need the live packaging trail."
            : "A build package is still being assembled from the latest project files.",
        label: latestBuildLikeJob.type === "deploy" ? "deploy packaging" : "packaging",
        tone: "warning" as const,
      };
    }

    if (latestBuildLikeJob?.status === "failed" || latestBuildLikeJob?.status === "timed_out") {
      return {
        detail: "The latest package job did not settle cleanly, so review Terminal before retrying.",
        label: "package needs retry",
        tone: "danger" as const,
      };
    }

    if (latestBuildLikeJob?.status === "succeeded") {
      return {
        detail:
          latestBuildLikeJob.type === "deploy"
            ? "A deploy package artifact is ready for operator handoff or download from this project screen."
            : "A build package artifact is ready for review or follow-up deploy packaging.",
        label: latestBuildLikeJob.type === "deploy" ? "deploy package ready" : "package ready",
        tone: "primary" as const,
      };
    }

    return {
      detail: `${support.detail} Run a build package first, then create a deploy package when you want a release handoff artifact.`,
      label: "not packaged",
      tone: "neutral" as const,
    };
  }

  if (project?.previewUrl && activeBuildJob) {
    return {
      detail: "An older preview is still available while a newer build is in flight. Reopen Terminal if you need the live build trail.",
      label: "preview updating",
      tone: "warning" as const,
    };
  }

  if (project?.previewUrl && activeDeployJob) {
    return {
      detail: "The latest settled preview is ready while deploy work continues in the background.",
      label: "preview ready",
      tone: "success" as const,
    };
  }

  if (project?.previewUrl) {
    return {
      detail: "A signed preview is ready. Flaude keeps the actual URL redacted until you open it.",
      label: "preview ready",
      tone: "success" as const,
    };
  }

  if (latestBuildLikeJob && !isTerminalStatus(latestBuildLikeJob.status)) {
    return {
      detail: "Build or deploy work is still running. Reopen Terminal for the live trail while preview output settles.",
      label: "building",
      tone: "warning" as const,
    };
  }

  if (latestBuildLikeJob?.status === "failed" || latestBuildLikeJob?.status === "timed_out") {
    return {
      detail: "The latest build or deploy did not finish cleanly, so no preview is available yet.",
      label: "needs retry",
      tone: "danger" as const,
    };
  }

  return {
    detail: "No preview is published yet. Save the file, run a build, then reopen once the artifact lands.",
    label: "not ready",
    tone: "neutral" as const,
  };
}

export function getProjectActionLabel(action: "build" | "deploy", jobs: ApiJob[], projectType?: string | null) {
  const support = getProjectArtifactSupport(projectType);
  if (action === "build" && !support.buildSupported) {
    return support.buildActionLabel;
  }
  if (action === "deploy" && !support.deploySupported) {
    return support.deployActionLabel;
  }

  const latest = jobs.find((job) => job.type === action) ?? null;

  if (!latest) {
    return action === "build" ? support.buildActionLabel : support.deployActionLabel;
  }

  if (!isTerminalStatus(latest.status)) {
    if (action === "build") {
      return support.artifactMode === "package" ? "Packaging..." : "Building...";
    }
    return support.artifactMode === "package" ? "Deploy packaging..." : "Deploying...";
  }

  if (latest.status === "succeeded") {
    if (action === "build") {
      return support.artifactMode === "package" ? "Rebuild package" : "Rebuild preview";
    }
    return support.artifactMode === "package" ? "Redeploy package" : "Deploy again";
  }

  if (action === "build") {
    return support.artifactMode === "package" ? "Retry package build" : "Retry build";
  }

  return support.artifactMode === "package" ? "Retry deploy package" : "Retry deploy";
}

export function normalizeProjectRecentPaths(
  recentPaths: string[] | null | undefined,
  availablePaths?: string[],
) {
  const allowed = availablePaths ? new Set(availablePaths) : null;
  const uniquePaths = Array.from(
    new Set(
      (recentPaths ?? [])
        .map((path) => path.trim())
        .filter((path) => path.length > 0 && (!allowed || allowed.has(path))),
    ),
  );

  return uniquePaths.slice(0, 8);
}

export function addRecentProjectPath(
  recentPaths: string[] | null | undefined,
  path: string | null | undefined,
  availablePaths?: string[],
) {
  const normalizedPath = path?.trim();
  if (!normalizedPath) {
    return normalizeProjectRecentPaths(recentPaths, availablePaths);
  }

  return normalizeProjectRecentPaths([normalizedPath, ...(recentPaths ?? [])], availablePaths);
}

export function pruneProjectFileDrafts(
  fileDrafts: Record<string, string>,
  availablePaths: string[] | null | undefined,
) {
  const allowed = new Set(availablePaths ?? []);
  return Object.fromEntries(
    Object.entries(fileDrafts).filter(([path]) => allowed.has(path)),
  );
}

export function resolveProjectEditorContent(input: {
  fileDrafts: Record<string, string>;
  path: string | null | undefined;
  serverContent: string | null | undefined;
}) {
  if (!input.path) {
    return "";
  }

  if (Object.prototype.hasOwnProperty.call(input.fileDrafts, input.path)) {
    return input.fileDrafts[input.path] ?? "";
  }

  return input.serverContent ?? "";
}

export function updateProjectFileDrafts(input: {
  fileDrafts: Record<string, string>;
  nextContent: string;
  path: string | null | undefined;
  serverContent: string | null | undefined;
}) {
  if (!input.path) {
    return input.fileDrafts;
  }

  const nextDrafts = { ...input.fileDrafts };
  if (input.serverContent !== null && input.serverContent !== undefined && input.nextContent === input.serverContent) {
    delete nextDrafts[input.path];
    return nextDrafts;
  }

  nextDrafts[input.path] = input.nextContent;
  return nextDrafts;
}

export function filterProjectFiles<T extends ProjectFileLike>(files: T[] | null | undefined, query: string) {
  const trimmedQuery = query.trim().toLowerCase();
  if (!trimmedQuery) {
    return files ?? [];
  }

  const queryParts = trimmedQuery.split(/\s+/).filter(Boolean);
  return (files ?? []).filter((file) => {
    const searchable = `${file.path.toLowerCase()} ${getFileName(file.path).toLowerCase()}`;
    return queryParts.every((part) => searchable.includes(part));
  });
}

export function getProjectQuickAccessPaths(input: {
  availablePaths: string[] | null | undefined;
  fileDrafts: Record<string, string>;
  recentPaths: string[] | null | undefined;
  selectedPath: string | null | undefined;
}) {
  return normalizeProjectRecentPaths(
    [
      input.selectedPath ?? "",
      ...Object.keys(input.fileDrafts),
      ...(input.recentPaths ?? []),
    ],
    input.availablePaths ?? undefined,
  );
}

export function summarizeProjectFileMetadata(input: {
  content: string;
  path: string;
  updatedAt: string;
}) {
  const fileName = getFileName(input.path);
  const extension = fileName.includes(".") ? fileName.split(".").pop() ?? "none" : "none";
  const lineCount = input.content.length > 0 ? input.content.split(/\r\n|\r|\n/).length : 1;

  return {
    directory: getDirectoryFromPath(input.path),
    extension,
    fileName,
    lineCount,
    updatedAt: input.updatedAt,
  };
}

export function buildProjectLocationModel(input: ProjectLocationModelInput) {
  const directory = getDirectoryFromPath(input.selectedPath);
  const projectRootLabel = input.projectName ? `${input.projectName} root` : "project root";
  const activeFileLabel = input.selectedPath ? getFileName(input.selectedPath) : "No file selected";

  return {
    activeFileLabel,
    directory,
    directoryDetail: input.selectedPath
      ? `Commands can stay focused on ${directory}, but mobile does not preserve a shell cwd between runs.`
      : "Pick a file to anchor the next terminal hop or chat request more tightly.",
    projectRootDetail: input.selectedPath
      ? `${input.selectedPath} resolves relative to the durable ${projectRootLabel}, not a device-local folder browser.`
      : `Files, previews, and deploy artifacts stay attached to the durable ${projectRootLabel}.`,
    projectRootLabel,
  };
}

export function buildProjectPreviewSummary(input: {
  artifacts: ProjectArtifact[];
  previewUrl: string | null;
}) {
  const artifactKinds = new Set(input.artifacts.map((artifact) => artifact.kind));
  const hasBuildArtifact = artifactKinds.has("build");
  const hasPreviewArtifact = artifactKinds.has("preview");
  const hasDeployArtifact = artifactKinds.has("deploy");

  if (input.previewUrl) {
    return {
      detail: hasDeployArtifact
        ? "Preview is ready on this device, and the latest deploy artifact is already recorded."
        : "Preview is ready on this device. Use Terminal if you need the full job trail.",
      label: "Preview ready",
      tone: "success" as const,
    };
  }

  if (hasPreviewArtifact) {
    return {
      detail: "A preview artifact exists, but the signed preview route is not ready in this snapshot yet.",
      label: "Preview syncing",
      tone: "warning" as const,
    };
  }

  if (hasDeployArtifact) {
    return {
      detail: hasBuildArtifact
        ? "Build and deploy package artifacts exist, even though this project has no mobile preview route."
        : "A deploy artifact exists, but this project does not have a mobile preview route to open here.",
      label: hasBuildArtifact ? "Package artifacts ready" : "Deploy recorded",
      tone: "primary" as const,
    };
  }

  if (hasBuildArtifact) {
    return {
      detail: "A build package artifact exists and can be opened from this project screen.",
      label: "Package ready",
      tone: "primary" as const,
    };
  }

  return {
    detail: "No preview artifact is ready yet. Build first, then reopen this project when the run settles.",
    label: "No preview yet",
    tone: "neutral" as const,
  };
}
