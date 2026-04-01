import { describe, expect, it } from "vitest";
import {
  getInboxNotificationActionLabel,
  getInboxNotificationContextLabel,
  getInboxNotificationSummary,
  getInboxNotificationTargetLabel,
  getInboxNotificationTone,
  sortInboxNotifications,
} from "./inbox";

describe("inbox helpers", () => {
  it("sorts the newest notifications first", () => {
    const sorted = sortInboxNotifications([
      {
        body: "Older",
        createdAt: "2026-03-30T00:00:00.000Z",
        entityId: "1",
        entityType: "job",
        id: "1",
        kind: "job",
        payload: {},
        readAt: null,
        title: "Older",
      },
      {
        body: "Newer",
        createdAt: "2026-03-31T00:00:00.000Z",
        entityId: "2",
        entityType: "job",
        id: "2",
        kind: "job",
        payload: {},
        readAt: null,
        title: "Newer",
      },
    ]);

    expect(sorted[0]?.id).toBe("2");
  });

  it("maps project routes into a clear action label", () => {
    expect(getInboxNotificationTargetLabel({ path: "/project/project_1" })).toBe("Open project");
    expect(getInboxNotificationActionLabel({ payload: { jobId: "job_1" } })).toBe("Open terminal");
  });

  it("changes follow-up copy once the notification was read", () => {
    expect(
      getInboxNotificationSummary({
        kind: "job",
        payload: { jobId: "job_1" },
        readAt: null,
      }),
    ).toContain("Open terminal");

    expect(
      getInboxNotificationSummary({
        kind: "job",
        payload: { jobId: "job_1" },
        readAt: "2026-03-31T00:00:00.000Z",
      }),
    ).toContain("again");
  });

  it("keeps tone and context labels honest", () => {
    expect(getInboxNotificationContextLabel({ kind: "security" })).toBe("Security alert");
    expect(getInboxNotificationTone({ kind: "policy", readAt: null })).toBe("danger");
    expect(getInboxNotificationTone({ kind: "usage", readAt: "2026-03-31T00:00:00.000Z" })).toBe("warning");
  });
});
