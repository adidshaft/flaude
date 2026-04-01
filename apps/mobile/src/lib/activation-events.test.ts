import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import {
  resetActivationCheckpointTracking,
  trackActivationCheckpoint,
} from "./activation-events";

vi.mock("./api", () => ({
  api: {
    trackActivationCheckpoint: vi.fn(async () => ({ ok: true })),
  },
}));

describe("activation checkpoint tracking", () => {
  beforeEach(() => {
    resetActivationCheckpointTracking();
    vi.clearAllMocks();
  });

  it("skips tracking when no workspace is available", async () => {
    await expect(
      trackActivationCheckpoint({
        checkpoint: "workspace.activation_viewed",
        surface: "Home",
        workspaceId: null,
      }),
    ).resolves.toBe(false);

    expect(api.trackActivationCheckpoint).not.toHaveBeenCalled();
  });

  it("deduplicates the same checkpoint per workspace and surface", async () => {
    await expect(
      trackActivationCheckpoint({
        checkpoint: "workspace.activation_viewed",
        surface: "Home",
        workspaceId: "workspace_1",
      }),
    ).resolves.toBe(true);
    await expect(
      trackActivationCheckpoint({
        checkpoint: "workspace.activation_viewed",
        surface: "Home",
        workspaceId: "workspace_1",
      }),
    ).resolves.toBe(false);

    expect(api.trackActivationCheckpoint).toHaveBeenCalledTimes(1);
  });

  it("releases the dedupe key when the request fails", async () => {
    vi.mocked(api.trackActivationCheckpoint).mockRejectedValueOnce(new Error("boom"));

    await expect(
      trackActivationCheckpoint({
        checkpoint: "workspace.blocked_viewed",
        surface: "Home",
        workspaceId: "workspace_1",
      }),
    ).resolves.toBe(false);
    await expect(
      trackActivationCheckpoint({
        checkpoint: "workspace.blocked_viewed",
        surface: "Home",
        workspaceId: "workspace_1",
      }),
    ).resolves.toBe(true);

    expect(api.trackActivationCheckpoint).toHaveBeenCalledTimes(2);
  });
});
