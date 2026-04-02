import { describe, expect, it } from "vitest";
import {
  buildRealtimeSocketUrl,
  getRealtimeAuthRecoveryAction,
  getReconnectDelayMs,
  isRealtimeAuthError,
  mergeRealtimeEvents,
  parseRealtimeEnvelope,
  parseRealtimeEvent,
} from "./realtime-core";

describe("realtime helpers", () => {
  it("builds a websocket url with the access token", () => {
    expect(buildRealtimeSocketUrl("https://api.example.com", "abc123")).toBe(
      "wss://api.example.com/v1/realtime?accessToken=abc123",
    );
  });

  it("parses valid events and rejects malformed envelopes", () => {
    expect(
      parseRealtimeEvent({
        createdAt: "2026-03-30T12:00:00.000Z",
        entityId: "job_123",
        entityType: "job",
        eventType: "job.completed",
        payload: { status: "succeeded" },
        seq: 9,
      }),
    ).toEqual({
      createdAt: "2026-03-30T12:00:00.000Z",
      entityId: "job_123",
      entityType: "job",
      eventType: "job.completed",
      payload: { status: "succeeded" },
      seq: 9,
    });

    expect(parseRealtimeEvent({ eventType: "job.completed" })).toBeNull();
  });

  it("parses error envelopes and spots auth failures", () => {
    expect(
      parseRealtimeEnvelope({
        code: "auth_expired",
        message: "Session expired. Sign in again to keep working.",
        retryable: false,
        type: "error",
      }),
    ).toEqual({
      code: "auth_expired",
      message: "Session expired. Sign in again to keep working.",
      retryable: false,
      type: "error",
    });

    expect(
      isRealtimeAuthError({
        code: "auth_expired",
        message: "Session expired. Sign in again to keep working.",
        retryable: false,
      }),
    ).toBe(true);
    expect(
      getRealtimeAuthRecoveryAction(
        {
          code: "auth_expired",
          message: "Session expired. Sign in again to keep working.",
          retryable: false,
        },
        true,
      ),
    ).toBe("refresh");
    expect(
      getRealtimeAuthRecoveryAction(
        {
          code: "auth_invalid",
          message: "Session token is invalid or expired.",
          retryable: false,
        },
        false,
      ),
    ).toBe("clear_session");
    expect(
      getRealtimeAuthRecoveryAction(
        {
          code: "auth_invalid",
          message: "Session token is invalid or expired.",
          retryable: false,
        },
        true,
      ),
    ).toBe("clear_session");
    expect(
      parseRealtimeEnvelope({
        event: {
          createdAt: "2026-03-30T12:00:00.000Z",
          entityId: "job_123",
          entityType: "job",
          eventType: "job.completed",
          payload: { status: "succeeded" },
          seq: 9,
        },
        type: "event",
      }),
    ).toEqual({
      event: {
        createdAt: "2026-03-30T12:00:00.000Z",
        entityId: "job_123",
        entityType: "job",
        eventType: "job.completed",
        payload: { status: "succeeded" },
        seq: 9,
      },
      type: "event",
    });
  });

  it("deduplicates and orders event tails", () => {
    const events = mergeRealtimeEvents(
      [
        {
          createdAt: "2026-03-30T12:00:00.000Z",
          entityId: "job_1",
          entityType: "job",
          eventType: "job.started",
          payload: {},
          seq: 1,
        },
      ],
      {
        createdAt: "2026-03-30T12:00:01.000Z",
        entityId: "job_1",
        entityType: "job",
        eventType: "job.completed",
        payload: {},
        seq: 2,
      },
    );

    expect(events.map((event) => event.seq)).toEqual([1, 2]);
    expect(
      mergeRealtimeEvents(events, {
        createdAt: "2026-03-30T12:00:02.000Z",
        entityId: "job_1",
        entityType: "job",
        eventType: "job.completed",
        payload: {},
        seq: 2,
      }),
    ).toEqual(events);
  });

  it("uses an exponential reconnect delay with a cap", () => {
    expect(getReconnectDelayMs(0)).toBe(1000);
    expect(getReconnectDelayMs(3)).toBe(8000);
    expect(getReconnectDelayMs(99)).toBe(15000);
  });
});
