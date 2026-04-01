import { describe, expect, it } from "vitest";
import {
  formatProjectTypeLabel,
  getProjectArtifactSupport,
  getProjectSurfaceSummary,
} from "./project-capabilities";

describe("project capability helpers", () => {
  it("describes website projects as preview-capable", () => {
    expect(formatProjectTypeLabel("website")).toBe("Website");
    expect(getProjectArtifactSupport("website")).toMatchObject({
      artifactMode: "preview",
      buildSupported: true,
      deploySupported: true,
      statusLabel: "preview + deploy supported",
      tone: "success",
    });
    expect(getProjectSurfaceSummary({ previewUrl: null, type: "website" })).toMatchObject({
      detail: "Website · preview not ready",
      statusLabel: "preview pending",
      statusTone: "neutral",
      typeLabel: "Website",
    });
  });

  it("distinguishes package-capable cloud services from unsupported mobile apps", () => {
    expect(getProjectArtifactSupport("cloud-service")).toMatchObject({
      artifactMode: "package",
      buildSupported: true,
      deploySupported: true,
      statusLabel: "package artifacts supported",
      tone: "primary",
    });
    expect(getProjectSurfaceSummary({ previewUrl: null, type: "cloud-service" })).toMatchObject({
      detail: "Cloud service · package artifacts supported",
      statusLabel: "package flow",
      statusTone: "primary",
      typeLabel: "Cloud service",
      typeTone: "primary",
    });
    expect(getProjectArtifactSupport("mobile-app")).toMatchObject({
      artifactMode: "none",
      buildSupported: false,
      deploySupported: false,
    });
    expect(getProjectSurfaceSummary({ previewUrl: "/preview", type: "mobile-app" })).toMatchObject({
      detail: "Mobile app · legacy preview ready",
      statusLabel: "legacy preview",
      statusTone: "primary",
      typeLabel: "Mobile app",
    });
  });
});
