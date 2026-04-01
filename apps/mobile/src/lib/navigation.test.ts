import { describe, expect, it } from "vitest";
import {
  getVisibleTopLevelRoutes,
  legacyTopLevelRouteNames,
  hiddenTopLevelRouteNames,
  isVisibleTopLevelRoute,
  normalizeTopLevelRouteName,
  topLevelRouteMeta,
  visibleTopLevelRouteNames,
} from "./navigation";

describe("navigation route map", () => {
  it("keeps the visible shell on home, chat, cli, and more", () => {
    expect(visibleTopLevelRouteNames).toEqual(["index", "chat", "terminal", "more"]);
    expect(topLevelRouteMeta.terminal.label).toBe("CLI");
  });

  it("retains secondary and compatibility routes as hidden", () => {
    expect(hiddenTopLevelRouteNames).toEqual(["projects", "usage", "runs", "inbox"]);
    expect(legacyTopLevelRouteNames).toEqual(["runs"]);
    expect(topLevelRouteMeta.projects.visible).toBe(false);
    expect(topLevelRouteMeta.runs.visible).toBe(false);
  });

  it("filters route objects to the visible tab shell", () => {
    expect(
      getVisibleTopLevelRoutes([
        { name: "index" },
        { name: "chat" },
        { name: "projects" },
        { name: "terminal" },
        { name: "usage" },
        { name: "more" },
      ]),
    ).toEqual([{ name: "index" }, { name: "chat" }, { name: "terminal" }, { name: "more" }]);
    expect(isVisibleTopLevelRoute("projects")).toBe(false);
  });

  it("keeps the legacy runs alias visible so the CLI tab still highlights", () => {
    expect(getVisibleTopLevelRoutes([{ name: "runs" }])).toEqual([{ name: "runs" }]);
  });

  it("deduplicates canonical and legacy CLI routes in the visible shell", () => {
    expect(
      getVisibleTopLevelRoutes([{ name: "terminal" }, { name: "runs" }, { name: "more" }]),
    ).toEqual([{ name: "terminal" }, { name: "more" }]);
  });

  it("deduplicates terminal and legacy runs routes in the visible shell", () => {
    expect(
      getVisibleTopLevelRoutes([{ name: "terminal" }, { name: "runs" }, { name: "more" }]),
    ).toEqual([{ name: "terminal" }, { name: "more" }]);
  });

  it("keeps the compatibility routes hidden from the visible shell", () => {
    expect(topLevelRouteMeta.usage.visible).toBe(false);
    expect(topLevelRouteMeta.inbox.visible).toBe(false);
    expect(topLevelRouteMeta.runs.label).toBe("Runs");
  });

  it("normalizes the legacy runs alias to terminal", () => {
    expect(normalizeTopLevelRouteName("runs")).toBe("terminal");
    expect(isVisibleTopLevelRoute("runs")).toBe(true);
  });
});
