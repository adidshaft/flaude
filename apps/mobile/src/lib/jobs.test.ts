import { describe, expect, it } from "vitest";
import { buildJobSummary, getJobTone, isTerminalJobStatus, summarizeJobEvent } from "./jobs";

describe("job helpers", () => {
  it("marks terminal statuses correctly", () => {
    expect(isTerminalJobStatus("succeeded")).toBe(true);
    expect(isTerminalJobStatus("running")).toBe(false);
  });

  it("maps risky statuses to danger tone", () => {
    expect(getJobTone("failed")).toBe("danger");
    expect(getJobTone("queued")).toBe("secondary");
    expect(getJobTone("succeeded")).toBe("primary");
  });

  it("builds readable job summaries", () => {
    expect(
      buildJobSummary({
        command: "pnpm build",
        status: "running",
        type: "sandbox_command",
      }),
    ).toContain("pnpm build");
  });

  it("summarizes usage update events", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "usage.updated",
        payload: { actualCostCents: 25 },
      }),
    ).toContain("$0.25");
  });

  it("summarizes canceled jobs clearly", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.canceled",
        payload: {},
      }),
    ).toContain("canceled");
  });

  it("summarizes execution failures with a stable label", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.failed",
        payload: {
          code: "sandbox_failed",
          message: "Command exited with status 1.",
          status: "failed",
        },
      }),
    ).toBe("Sandbox command failed. Command exited with status 1.");
  });
});
