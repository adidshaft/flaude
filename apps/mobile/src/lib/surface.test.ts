import { describe, expect, it } from "vitest";
import { formatDataFreshness, getRefreshStatusLabel, getRefreshStatusTone, getRequestErrorMessage } from "./surface";

describe("surface helpers", () => {
  it("formats data freshness into compact sync copy", () => {
    expect(formatDataFreshness(10_000, 20_000)).toBe("Updated just now");
    expect(formatDataFreshness(0, 20_000)).toBe("Not synced yet");
    expect(formatDataFreshness(0)).toBe("Not synced yet");
    expect(formatDataFreshness(10_000, 130_000)).toBe("Updated 2m ago");
  });

  it("maps refresh posture into labels and tones", () => {
    expect(getRefreshStatusLabel({ error: null, hasData: true, isFetching: false })).toBe("Synced");
    expect(getRefreshStatusLabel({ error: new Error("nope"), hasData: true, isFetching: false })).toBe(
      "Showing saved view",
    );
    expect(getRefreshStatusTone({ error: new Error("nope"), hasData: false, isFetching: false })).toBe("danger");
    expect(getRefreshStatusTone({ error: null, hasData: true, isFetching: true })).toBe("primary");
  });

  it("prefers honest request copy for auth and retryable failures", () => {
    expect(getRequestErrorMessage({ code: "auth_expired", message: "expired" })).toContain("session expired");
    expect(getRequestErrorMessage({ message: "offline", retryable: true })).toContain("network");
    expect(getRequestErrorMessage(new Error("Custom"))).toBe("Custom");
  });
});
