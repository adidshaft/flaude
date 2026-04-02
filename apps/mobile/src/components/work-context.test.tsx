// @vitest-environment jsdom

import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderTree } from "../test/render-tree";

vi.mock("react-native", async () => await vi.importActual<typeof import("react-native")>("react-native"));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));

const { WorkContextCard } = await import("./work-context");

describe("WorkContextCard", () => {
  it("keeps context labels and values readable as separate tokens", async () => {
    const { text } = await renderTree(
      React.createElement(WorkContextCard, {
        detail: "Keep workspace, project, and CLI context readable on a narrow phone.",
        items: [
          {
            detail: "Billing or access changes still happen outside the app.",
            label: "Workspace",
            onPress: vi.fn(),
            statusLabel: "Invited beta access",
            statusTone: "primary",
            value: "Very Long Workspace Name That Should Still Read Clearly",
          },
          {
            detail: "Project-scoped work is available from chat, terminal, or projects.",
            label: "Project",
            statusLabel: "scoped",
            statusTone: "primary",
            value: "Landing Experience Refresh",
          },
        ],
        title: "Current context",
      }),
    );

    expect(text).toContain("Current context");
    expect(text).toContain("Workspace");
    expect(text).toContain("Very Long Workspace Name That Should Still Read Clearly");
    expect(text).toContain("Invited beta access");
    expect(text).toContain("Project");
    expect(text).toContain("Landing Experience Refresh");
  });
});
