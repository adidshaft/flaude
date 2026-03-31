import type { ApiJob } from "./api";

type ProjectLike = {
  previewUrl: string | null;
};

type ProjectArtifact = {
  kind: string;
};

function isTerminalStatus(status: string) {
  return ["blocked_by_policy", "canceled", "failed", "succeeded", "timed_out"].includes(status);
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

  if (project?.previewUrl && activeBuildJob) {
    return {
      detail: "An older preview is still available while a newer build is in flight. Reopen Runs if you need the live build trail.",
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
      detail: "Build or deploy work is still running. Reopen runs for the live trail while preview output settles.",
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

export function getProjectActionLabel(action: "build" | "deploy", jobs: ApiJob[]) {
  const latest = jobs.find((job) => job.type === action) ?? null;

  if (!latest) {
    return action === "build" ? "Build preview" : "Deploy artifact";
  }

  if (!isTerminalStatus(latest.status)) {
    return action === "build" ? "Building..." : "Deploying...";
  }

  if (latest.status === "succeeded") {
    return action === "build" ? "Rebuild preview" : "Deploy again";
  }

  return action === "build" ? "Retry build" : "Retry deploy";
}

export function buildProjectPreviewSummary(input: {
  artifacts: ProjectArtifact[];
  previewUrl: string | null;
}) {
  const artifactKinds = new Set(input.artifacts.map((artifact) => artifact.kind));
  const hasPreviewArtifact = artifactKinds.has("preview");
  const hasDeployArtifact = artifactKinds.has("deploy");

  if (input.previewUrl) {
    return {
      detail: hasDeployArtifact
        ? "Preview is ready on this device, and the latest deploy artifact is already recorded."
        : "Preview is ready on this device. Use Runs if you need the full job trail.",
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
      detail: "A deploy artifact exists, but this project does not have a mobile preview route to open here.",
      label: "Deploy recorded",
      tone: "primary" as const,
    };
  }

  return {
    detail: "No preview artifact is ready yet. Build first, then reopen this project when the run settles.",
    label: "No preview yet",
    tone: "neutral" as const,
  };
}
