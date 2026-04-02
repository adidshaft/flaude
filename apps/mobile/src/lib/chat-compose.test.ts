import { describe, expect, it } from "vitest";
import { getComposeActionLabel, getComposeContextLine, getComposeDraftSummary } from "./chat-compose";

describe("chat compose helpers", () => {
  it("promotes longer drafts into focused compose", () => {
    expect(getComposeActionLabel("Short prompt")).toBe("Expand");
    expect(getComposeActionLabel("Line 1\nLine 2\nLine 3\nLine 4")).toBe("Focus compose");
  });

  it("builds a stable thread context line for compose surfaces", () => {
    expect(
      getComposeContextLine({
        projectName: "Landing site",
        threadTitle: "Refine mobile shell",
      }),
    ).toBe("Refine mobile shell · Landing site");

    expect(getComposeContextLine({})).toBe("New thread · Workspace-wide");
  });

  it("summarizes draft length for compact and focused compose views", () => {
    expect(getComposeDraftSummary("Alpha\nBeta")).toEqual({
      characterCount: 10,
      lineCount: 2,
      lineLabel: "2 lines",
    });
  });
});
