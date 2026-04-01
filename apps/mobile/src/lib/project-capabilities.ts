type ProjectType = "website" | "cloud-service" | "mobile-app" | string | null | undefined;

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

type ProjectArtifactSupport = {
  artifactMode: "none" | "package" | "preview";
  buildSupported: boolean;
  buildActionLabel: string;
  deploySupported: boolean;
  deployActionLabel: string;
  detail: string;
  openActionLabel: string;
  statusLabel: string;
  tone: Tone;
};

export function formatProjectTypeLabel(projectType: ProjectType) {
  switch (projectType) {
    case "website":
      return "Website";
    case "cloud-service":
      return "Cloud service";
    case "mobile-app":
      return "Mobile app";
    default:
      return "Project";
  }
}

export function getProjectArtifactSupport(projectType: ProjectType): ProjectArtifactSupport {
  switch (projectType) {
    case "website":
      return {
        artifactMode: "preview",
        buildSupported: true,
        buildActionLabel: "Build preview",
        deploySupported: true,
        deployActionLabel: "Deploy artifact",
        detail: "Static website projects can build signed previews and create deploy artifacts from this mobile flow.",
        openActionLabel: "Open preview",
        statusLabel: "preview + deploy supported",
        tone: "success",
      };
    case "cloud-service":
      return {
        artifactMode: "package",
        buildSupported: true,
        buildActionLabel: "Build package",
        deploySupported: true,
        deployActionLabel: "Create deploy package",
        detail:
          "Cloud service projects can package source snapshots into build and deploy artifacts from mobile, but Flaude still does not run a broad framework or runtime deployment target here.",
        openActionLabel: "Download package",
        statusLabel: "package artifacts supported",
        tone: "primary",
      };
    case "mobile-app":
      return {
        artifactMode: "none",
        buildSupported: false,
        buildActionLabel: "Build unsupported",
        deploySupported: false,
        deployActionLabel: "Deploy unsupported",
        detail:
          "Mobile app projects keep files, chat, and terminal context on mobile, but Flaude does not produce app bundles or releases from this flow yet.",
        openActionLabel: "Preview unavailable",
        statusLabel: "website-only artifacts",
        tone: "warning",
      };
    default:
      return {
        artifactMode: "none",
        buildSupported: false,
        buildActionLabel: "Build unsupported",
        deploySupported: false,
        deployActionLabel: "Deploy unsupported",
        detail: "This project type does not expose mobile build or deploy artifact support yet.",
        openActionLabel: "Artifact unavailable",
        statusLabel: "artifacts unavailable",
        tone: "warning",
      };
  }
}

export function getProjectSurfaceSummary(input: {
  previewUrl: string | null;
  type?: ProjectType;
}) {
  const typeLabel = formatProjectTypeLabel(input.type);
  const support = getProjectArtifactSupport(input.type);

  if (support.artifactMode === "preview") {
    return {
      detail: `${typeLabel} · ${input.previewUrl ? "preview ready" : "preview not ready"}`,
      statusLabel: input.previewUrl ? "preview ready" : "preview pending",
      statusTone: input.previewUrl ? ("success" as const) : ("neutral" as const),
      typeLabel,
      typeTone: "neutral" as const,
    };
  }

  if (support.artifactMode === "package") {
    return {
      detail: `${typeLabel} · ${input.previewUrl ? "legacy preview ready" : "package artifacts supported"}`,
      statusLabel: input.previewUrl ? "legacy preview" : "package flow",
      statusTone: "primary" as const,
      typeLabel,
      typeTone: support.tone,
    };
  }

  return {
    detail: `${typeLabel} · ${input.previewUrl ? "legacy preview ready" : "preview unsupported"}`,
    statusLabel: input.previewUrl ? "legacy preview" : "unsupported",
    statusTone: input.previewUrl ? ("primary" as const) : ("warning" as const),
    typeLabel,
    typeTone: support.tone,
  };
}
