import { describe, expect, it } from "vitest";
import {
  getVisibleTopLevelRoutes,
  hiddenTopLevelRouteNames,
  isVisibleTopLevelRoute,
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
});
