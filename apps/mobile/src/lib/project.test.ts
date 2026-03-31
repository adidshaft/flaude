import { describe, expect, it } from "vitest";
import { buildProjectActivityPosture, getProjectJobs } from "./project";

describe("project helpers", () => {
  it("filters project jobs newest-first", () => {
    const jobs = getProjectJobs(
      [
        { createdAt: "2026-03-31T10:00:00.000Z", id: "job_1", projectId: "project_1" },
        { createdAt: "2026-03-31T12:00:00.000Z", id: "job_2", projectId: "project_1" },
        { createdAt: "2026-03-31T11:00:00.000Z", id: "job_3", projectId: "project_2" },
      ] as never,
      "project_1",
    );

    expect(jobs.map((job) => job.id)).toEqual(["job_2", "job_1"]);
  });

  it("keeps preview truth honest while a newer build is still running", () => {
    expect(
      buildProjectActivityPosture(
        { previewUrl: "/v1/artifacts/artifact_1/content" },
        [
          {
            createdAt: "2026-03-31T12:00:00.000Z",
            errorMessage: null,
            projectId: "project_1",
            status: "running",
            type: "build",
          },
        ] as never,
      ),
    ).toMatchObject({
      previewLabel: "Preview updating",
      previewTone: "warning",
    });
  });

  it("surfaces a failed build as preview unavailable when nothing settled", () => {
    expect(
      buildProjectActivityPosture(
        { previewUrl: null },
        [
          {
            createdAt: "2026-03-31T12:00:00.000Z",
            errorMessage: "Bundler failed.",
            projectId: "project_1",
            status: "failed",
            type: "build",
          },
        ] as never,
      ),
    ).toMatchObject({
      previewDetail: "Bundler failed.",
      previewLabel: "Preview unavailable",
      previewTone: "danger",
    });
  });
});
