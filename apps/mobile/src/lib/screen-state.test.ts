import { describe, expect, it, vi } from "vitest";
import { describeCollectionState, describeLastUpdated, isNetworkRequestError } from "./screen-state";

describe("screen state helpers", () => {
  it("detects retryable network failures", () => {
    expect(isNetworkRequestError({ message: "Network request failed", retryable: true })).toBe(true);
    expect(isNetworkRequestError(new Error("Fetch timeout while offline"))).toBe(true);
    expect(isNetworkRequestError(new Error("Forbidden"))).toBe(false);
  });

  it("describes loading, offline, and empty states", () => {
    expect(
      describeCollectionState({
        emptyDetail: "No items yet.",
        emptyTitle: "Empty",
        error: null,
        hasData: false,
        isFetching: false,
        isLoading: true,
      }),
    ).toMatchObject({ title: "Loading", tone: "neutral" });

    expect(
      describeCollectionState({
        emptyDetail: "No items yet.",
        emptyTitle: "Empty",
        error: { message: "Network request failed", retryable: true },
        hasData: false,
        isFetching: false,
        isLoading: false,
      }),
    ).toMatchObject({ title: "Offline", tone: "warning" });

    expect(
      describeCollectionState({
        emptyDetail: "No items yet.",
        emptyTitle: "Empty",
        error: null,
        hasData: false,
        isFetching: false,
        isLoading: false,
      }),
    ).toMatchObject({ title: "Empty", tone: "neutral" });
  });

  it("describes background refresh when cached data exists", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-31T12:00:00.000Z"));

    expect(
      describeCollectionState({
        emptyDetail: "No items yet.",
        emptyTitle: "Empty",
        error: null,
        hasData: true,
        isFetching: true,
        isLoading: false,
        updatedAt: Date.now() - 10_000,
      }),
    ).toMatchObject({ title: "Refreshing", tone: "primary" });

    expect(describeLastUpdated(Date.now() - 5_000)).toBe("Updated just now");
    expect(describeLastUpdated(Date.now() - 45_000)).toBe("Updated 45s ago");
    expect(describeLastUpdated(Date.now() - 2 * 60_000)).toBe("Updated 2m ago");

    vi.useRealTimers();
  });
});
