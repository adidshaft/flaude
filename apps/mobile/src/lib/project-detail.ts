import type { ApiJob } from "./api";
import { formatProjectTypeLabel, getProjectArtifactSupport } from "./project-capabilities";

type ProjectLike = {
  previewUrl: string | null;
  type?: string | null;
};

type ProjectFileLike = {
  path: string;
  updatedAt: string;
};

type ProjectLocationModelInput = {
  projectName?: string | null;
  selectedPath?: string | null;
};

type ProjectTreeNode = {
  children: Map<string, ProjectTreeNode>;
  file: ProjectFileLike | null;
  name: string;
  path: string;
};

export type ProjectTreeRow<T extends ProjectFileLike = ProjectFileLike> =
  | {
      childCount: number;
      depth: number;
      kind: "directory";
      key: string;
      name: string;
      path: string;
    }
  | {
      depth: number;
      file: T;
      kind: "file";
      key: string;
      name: string;
      path: string;
    };

export type ProjectFileVisual = {
  accent: string;
  accentSoft: string;
  badgeLabel: string;
  editorSurface: string;
  icon: string;
};

export type ProjectLocationModel = {
  activeFileLabel: string;
  commandFocusDetail: string;
  commandFocusLabel: string;
  commandFocusStatusLabel: "directory focus" | "root focus";
  commandFocusTone: "neutral" | "primary";
  hasSelectedPath: boolean;
  projectRootDetail: string;
  projectRootLabel: string;
  selectedDirectoryLabel: string;
  selectedPathDetail: string;
  selectedPathLabel: string;
  selectedPathStatusLabel: "pick a file" | "selected path";
  selectedPathTone: "neutral" | "primary";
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

function buildProjectTreeNode(name: string, path: string): ProjectTreeNode {
  return {
    children: new Map(),
    file: null,
    name,
    path,
  };
}

function countDescendantFiles(node: ProjectTreeNode): number {
  let total = node.file ? 1 : 0;
  for (const child of node.children.values()) {
    total += countDescendantFiles(child);
  }
  return total;
}

function getFileExtension(path: string) {
  const fileName = getFileName(path);
  if (!fileName.includes(".")) {
    return "";
  }

  return fileName.split(".").pop()?.toLowerCase() ?? "";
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

export function buildProjectTreeRows<T extends ProjectFileLike>(files: T[] | null | undefined): ProjectTreeRow<T>[] {
  const root = buildProjectTreeNode("", "");

  for (const file of files ?? []) {
    const segments = file.path.split("/").filter(Boolean);
    let cursor = root;

    segments.forEach((segment, index) => {
      const nextPath = cursor.path ? `${cursor.path}/${segment}` : segment;
      const existing = cursor.children.get(segment) ?? buildProjectTreeNode(segment, nextPath);
      if (!cursor.children.has(segment)) {
        cursor.children.set(segment, existing);
      }

      cursor = existing;
      if (index === segments.length - 1) {
        cursor.file = file;
      }
    });
  }

  const rows: ProjectTreeRow<T>[] = [];

  function visit(node: ProjectTreeNode, depth: number) {
    const directories = [...node.children.values()]
      .filter((child) => child.file === null)
      .sort((left, right) => left.name.localeCompare(right.name));
    const filesOnly = [...node.children.values()]
      .filter((child): child is ProjectTreeNode & { file: T } => child.file !== null)
      .sort((left, right) => left.name.localeCompare(right.name));

    directories.forEach((child) => {
      rows.push({
        childCount: countDescendantFiles(child),
        depth,
        key: `dir:${child.path}`,
        kind: "directory",
        name: child.name,
        path: child.path,
      });
      visit(child, depth + 1);
    });

    filesOnly.forEach((child) => {
      rows.push({
        depth,
        file: child.file,
        key: `file:${child.path}`,
        kind: "file",
        name: child.name,
        path: child.path,
      });
    });
  }

  visit(root, 0);
  return rows;
}

export function getProjectFileVisual(path: string | null | undefined): ProjectFileVisual {
  const extension = getFileExtension(path ?? "");

  switch (extension) {
    case "tsx":
    case "jsx":
      return {
        accent: "#3B82F6",
        accentSoft: "#DBEAFE",
        badgeLabel: extension || "component",
        editorSurface: "#EFF6FF",
        icon: "code",
      };
    case "ts":
    case "js":
        return {
        accent: "#2563EB",
        accentSoft: "#DBEAFE",
        badgeLabel: extension || "script",
        editorSurface: "#F8FBFF",
        icon: "terminal",
      };
    case "json":
    case "yaml":
    case "yml":
    case "toml":
    case "env":
      return {
        accent: "#0F766E",
        accentSoft: "#CCFBF1",
        badgeLabel: extension || "config",
        editorSurface: "#F0FDFA",
        icon: "settings",
      };
    case "md":
      return {
        accent: "#7C3AED",
        accentSoft: "#EDE9FE",
        badgeLabel: "docs",
        editorSurface: "#F5F3FF",
        icon: "article",
      };
    case "css":
    case "scss":
      return {
        accent: "#EA580C",
        accentSoft: "#FFEDD5",
        badgeLabel: extension || "styles",
        editorSurface: "#FFF7ED",
        icon: "palette",
      };
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
    case "webp":
    case "svg":
      return {
        accent: "#BE185D",
        accentSoft: "#FCE7F3",
        badgeLabel: "asset",
        editorSurface: "#FDF2F8",
        icon: "image",
      };
    case "sh":
      return {
        accent: "#4B5563",
        accentSoft: "#E5E7EB",
        badgeLabel: "shell",
        editorSurface: "#F9FAFB",
        icon: "terminal",
      };
    default:
      return {
        accent: "#6B7280",
        accentSoft: "#E5E7EB",
        badgeLabel: extension ? `.${extension}` : "file",
        editorSurface: "#F9FAFB",
        icon: "description",
      };
  }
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

export function buildProjectLocationModel(input: ProjectLocationModelInput): ProjectLocationModel {
  const hasSelectedPath = Boolean(input.selectedPath);
  const selectedDirectoryLabel = getDirectoryFromPath(input.selectedPath);
  const projectRootLabel = input.projectName ? `${input.projectName} root` : "project root";
  const activeFileLabel = input.selectedPath ? getFileName(input.selectedPath) : "No file selected";
  const commandFocusLabel = hasSelectedPath && selectedDirectoryLabel !== "project root"
    ? selectedDirectoryLabel
    : projectRootLabel;

  return {
    activeFileLabel,
    commandFocusDetail: hasSelectedPath
      ? `Chat and terminal follow-up can target ${commandFocusLabel}, but each command still starts without a persistent shell cwd.`
      : `Without a selected path, chat and terminal follow-up stay scoped to ${projectRootLabel}. Mobile still does not preserve a shell cwd between commands.`,
    commandFocusLabel,
    commandFocusStatusLabel: hasSelectedPath && selectedDirectoryLabel !== "project root"
      ? "directory focus"
      : "root focus",
    commandFocusTone: hasSelectedPath ? "primary" : "neutral",
    hasSelectedPath,
    projectRootDetail: hasSelectedPath
      ? `${input.selectedPath} stays relative to the durable ${projectRootLabel}, not a device-local folder browser.`
      : `Files, previews, and command targeting stay attached to the durable ${projectRootLabel}.`,
    projectRootLabel,
    selectedDirectoryLabel,
    selectedPathDetail: hasSelectedPath
      ? `${activeFileLabel} stays inside ${projectRootLabel} and can tighten follow-up work on phone.`
      : "Pick a file when you want chat or terminal follow-up to narrow beyond the project root.",
    selectedPathLabel: input.selectedPath ?? "No file selected",
    selectedPathStatusLabel: hasSelectedPath ? "selected path" : "pick a file",
    selectedPathTone: hasSelectedPath ? "primary" : "neutral",
  };
}
