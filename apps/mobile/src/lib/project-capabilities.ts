type ProjectType = "website" | "cloud-service" | "mobile-app" | string | null | undefined;

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

type ProjectArtifactSupport = {
  buildSupported: boolean;
  deploySupported: boolean;
  detail: string;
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
        buildSupported: true,
        deploySupported: true,
        detail: "Static website projects can build signed previews and create deploy artifacts from this mobile flow.",
        statusLabel: "preview + deploy supported",
        tone: "success",
      };
    case "cloud-service":
      return {
        buildSupported: false,
        deploySupported: false,
        detail:
          "Cloud service projects keep files, chat, and terminal context on mobile, but Flaude does not package or deploy services from this flow yet.",
        statusLabel: "website-only artifacts",
        tone: "warning",
      };
    case "mobile-app":
      return {
        buildSupported: false,
        deploySupported: false,
        detail:
          "Mobile app projects keep files, chat, and terminal context on mobile, but Flaude does not produce app bundles or releases from this flow yet.",
        statusLabel: "website-only artifacts",
        tone: "warning",
      };
    default:
      return {
        buildSupported: false,
        deploySupported: false,
        detail: "This project type does not expose mobile build or deploy artifact support yet.",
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

  if (support.buildSupported) {
    return {
      detail: `${typeLabel} · ${input.previewUrl ? "preview ready" : "preview not ready"}`,
      statusLabel: input.previewUrl ? "preview ready" : "preview pending",
      statusTone: input.previewUrl ? ("success" as const) : ("neutral" as const),
      typeLabel,
      typeTone: "neutral" as const,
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
