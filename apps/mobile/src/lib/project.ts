import type { ApiJob } from "./api";
import { getProjectArtifactSupport } from "./project-capabilities";

type ProjectLike = {
  name?: string;
  previewUrl: string | null;
  type?: string | null;
};

type ProjectActivityPosture = {
  buildLabel: string;
  buildTone: "danger" | "neutral" | "primary" | "success" | "warning";
  deployLabel: string;
  deployTone: "danger" | "neutral" | "primary" | "success" | "warning";
  previewDetail: string;
  previewLabel: string;
  previewTone: "danger" | "neutral" | "primary" | "success" | "warning";
};

function sortJobsByCreatedAt(jobs: ApiJob[]) {
  return [...jobs].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
}

function getLatestJobOfType(jobs: ApiJob[], type: "build" | "deploy") {
  return sortJobsByCreatedAt(jobs).find((job) => job.type === type) ?? null;
}

function getJobLabel(job: ApiJob | null, typeLabel: "Build" | "Deploy") {
  if (!job) {
    return `${typeLabel} not started`;
  }

  if (job.status === "running" || job.status === "queued" || job.status === "canceling") {
    return `${typeLabel} ${job.status.replaceAll("_", " ")}`;
  }

  if (job.status === "succeeded") {
    return `${typeLabel} ready`;
  }

  return `${typeLabel} needs review`;
}

function getJobTone(job: ApiJob | null): ProjectActivityPosture["buildTone"] {
  if (!job) {
    return "neutral";
  }

  if (job.status === "succeeded") {
    return "success";
  }
  if (job.status === "queued" || job.status === "running" || job.status === "canceling") {
    return "warning";
  }
  if (job.status === "failed" || job.status === "timed_out" || job.status === "blocked_by_policy") {
    return "danger";
  }

  return "neutral";
}

export function getProjectJobs(jobs: ApiJob[] | null | undefined, projectId: string) {
  return sortJobsByCreatedAt((jobs ?? []).filter((job) => job.projectId === projectId));
}

export function filterProjects<T extends ProjectLike>(projects: T[] | null | undefined, query: string) {
  const trimmedQuery = query.trim().toLowerCase();
  if (!trimmedQuery) {
    return projects ?? [];
  }

  const parts = trimmedQuery.split(/\s+/).filter(Boolean);
  return (projects ?? []).filter((project) => {
    const support = getProjectArtifactSupport(project.type);
    const searchable = [
      project.name,
      project.type ?? "",
      project.previewUrl ? "preview ready" : "preview pending",
      support.artifactMode === "package" ? "package build deploy artifact" : "",
    ]
      .join(" ")
      .toLowerCase();
    return parts.every((part) => searchable.includes(part));
  });
}

export function buildProjectActivityPosture(project: ProjectLike, jobs: ApiJob[] | null | undefined): ProjectActivityPosture {
  const buildJob = getLatestJobOfType(jobs ?? [], "build");
  const deployJob = getLatestJobOfType(jobs ?? [], "deploy");
  const hasPreview = Boolean(project.previewUrl);
  const support = getProjectArtifactSupport(project.type);

  if (support.artifactMode === "none") {
    return {
      buildLabel: support.buildActionLabel,
      buildTone: "warning",
      deployLabel: support.deployActionLabel,
      deployTone: "warning",
      previewDetail: hasPreview
        ? `${support.detail} An older preview is still available on this device, but new artifact jobs are disabled for this project type.`
        : support.detail,
      previewLabel: hasPreview ? "Legacy preview" : "Preview unsupported",
      previewTone: hasPreview ? "primary" : "warning",
    };
  }

  if (support.artifactMode === "package") {
    if (buildJob && (buildJob.status === "queued" || buildJob.status === "running" || buildJob.status === "canceling")) {
      return {
        buildLabel: getJobLabel(buildJob, "Build"),
        buildTone: getJobTone(buildJob),
        deployLabel: getJobLabel(deployJob, "Deploy"),
        deployTone: getJobTone(deployJob),
        previewDetail: "A service package is being assembled from the latest project files.",
        previewLabel: "Package building",
        previewTone: "warning",
      };
    }

    if (deployJob && (deployJob.status === "queued" || deployJob.status === "running" || deployJob.status === "canceling")) {
      return {
        buildLabel: getJobLabel(buildJob, "Build"),
        buildTone: getJobTone(buildJob),
        deployLabel: getJobLabel(deployJob, "Deploy"),
        deployTone: getJobTone(deployJob),
        previewDetail: "A deploy package is being assembled for handoff or release review.",
        previewLabel: "Deploy packaging",
        previewTone: "warning",
      };
    }

    if (deployJob?.status === "succeeded" || buildJob?.status === "succeeded") {
      return {
        buildLabel: getJobLabel(buildJob, "Build"),
        buildTone: getJobTone(buildJob),
        deployLabel: getJobLabel(deployJob, "Deploy"),
        deployTone: getJobTone(deployJob),
        previewDetail:
          deployJob?.status === "succeeded"
            ? "A deploy package artifact is ready from this service project."
            : "A build package artifact is ready for review or follow-up deploy packaging.",
        previewLabel: deployJob?.status === "succeeded" ? "Deploy package ready" : "Package ready",
        previewTone: "primary",
      };
    }

    return {
      buildLabel: getJobLabel(buildJob, "Build"),
      buildTone: getJobTone(buildJob),
      deployLabel: getJobLabel(deployJob, "Deploy"),
      deployTone: getJobTone(deployJob),
      previewDetail:
        "This project can create package artifacts from mobile, but it does not expose a full runtime deploy target here.",
      previewLabel: "Package flow available",
      previewTone: "primary",
    };
  }

  if (buildJob && (buildJob.status === "queued" || buildJob.status === "running" || buildJob.status === "canceling")) {
    return {
      buildLabel: getJobLabel(buildJob, "Build"),
      buildTone: getJobTone(buildJob),
      deployLabel: getJobLabel(deployJob, "Deploy"),
      deployTone: getJobTone(deployJob),
      previewDetail: hasPreview
        ? "An older preview is still available while a newer build is in flight."
        : "A preview is being prepared. Open Terminal for the live build state if this takes longer than expected.",
      previewLabel: hasPreview ? "Preview updating" : "Preview building",
      previewTone: "warning",
    };
  }

  if (deployJob && (deployJob.status === "queued" || deployJob.status === "running" || deployJob.status === "canceling")) {
    return {
      buildLabel: getJobLabel(buildJob, "Build"),
      buildTone: getJobTone(buildJob),
      deployLabel: getJobLabel(deployJob, "Deploy"),
      deployTone: getJobTone(deployJob),
      previewDetail: hasPreview
        ? "The last settled preview is still openable while deploy finishes."
        : "Deploy work is active, but no preview has settled for this project yet.",
      previewLabel: hasPreview ? "Preview ready" : "Waiting on preview",
      previewTone: hasPreview ? "success" : "warning",
    };
  }

  if (buildJob && buildJob.status !== "succeeded" && !hasPreview) {
    return {
      buildLabel: getJobLabel(buildJob, "Build"),
      buildTone: getJobTone(buildJob),
      deployLabel: getJobLabel(deployJob, "Deploy"),
      deployTone: getJobTone(deployJob),
      previewDetail:
        buildJob.errorMessage?.trim() ||
        "The last build did not settle a preview. Reopen Terminal before retrying from mobile.",
      previewLabel: "Preview unavailable",
      previewTone: "danger",
    };
  }

  if (hasPreview) {
    return {
      buildLabel: getJobLabel(buildJob, "Build"),
      buildTone: getJobTone(buildJob),
      deployLabel: getJobLabel(deployJob, "Deploy"),
      deployTone: getJobTone(deployJob),
      previewDetail: "Open the latest settled preview from this device. The signed URL itself stays redacted in the UI.",
      previewLabel: "Preview ready",
      previewTone: "success",
    };
  }

  return {
    buildLabel: getJobLabel(buildJob, "Build"),
    buildTone: getJobTone(buildJob),
    deployLabel: getJobLabel(deployJob, "Deploy"),
    deployTone: getJobTone(deployJob),
    previewDetail: "No preview has settled yet. Build first, then deploy only when the preview looks right.",
    previewLabel: "No preview yet",
    previewTone: "neutral",
  };
}
