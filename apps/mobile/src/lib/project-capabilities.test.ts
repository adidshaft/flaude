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

  it("marks non-website projects as unsupported for mobile artifact flows", () => {
    expect(getProjectArtifactSupport("cloud-service")).toMatchObject({
      buildSupported: false,
      deploySupported: false,
      statusLabel: "website-only artifacts",
      tone: "warning",
    });
    expect(getProjectSurfaceSummary({ previewUrl: null, type: "cloud-service" })).toMatchObject({
      detail: "Cloud service · preview unsupported",
      statusLabel: "unsupported",
      statusTone: "warning",
      typeLabel: "Cloud service",
      typeTone: "warning",
    });
    expect(getProjectSurfaceSummary({ previewUrl: "/preview", type: "mobile-app" })).toMatchObject({
      detail: "Mobile app · legacy preview ready",
      statusLabel: "legacy preview",
      statusTone: "primary",
      typeLabel: "Mobile app",
    });
  });
});
