import { describe, expect, it } from "vitest";
import { closeTestServer, createTestServer, waitFor } from "./test-helpers";

const MAX_REALTIME_SUBSCRIPTIONS = 16;

type RealtimeMessage = {
  code?: string;
  event?: {
    entityId: string;
    entityType: string;
    eventType: string;
    payload: Record<string, unknown>;
    seq: number;
  };
  key?: string;
  message?: string;
  requestId?: string;
  type?: string;
};

function createRealtimeSocketUrl(baseUrl: string, accessToken: string) {
  const url = new URL("/v1/realtime", baseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("accessToken", accessToken);
  return url.toString();
}

async function listenTestServer(app: Awaited<ReturnType<typeof createTestServer>>) {
  const address = await app.listen({
    host: "127.0.0.1",
    port: 0,
  });

  return address.endsWith("/") ? address.slice(0, -1) : address;
}

async function openRealtimeSocket(baseUrl: string, accessToken: string) {
  const WebSocketCtor = (
    globalThis as typeof globalThis & {
      WebSocket?: new (url: string) => {
        addEventListener: (type: string, listener: (event: any) => void) => void;
        close: () => void;
        send: (message: string) => void;
      };
    }
  ).WebSocket;
  if (!WebSocketCtor) {
    throw new Error("WebSocket is unavailable in this Node runtime.");
  }

  const socket = new WebSocketCtor(createRealtimeSocketUrl(baseUrl, accessToken));
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Realtime socket did not open in time.")), 5_000);
    socket.addEventListener("open", () => {
      clearTimeout(timeout);
      resolve();
    });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Realtime socket failed to open."));
    });
  });

  return socket;
}

function createRealtimeInbox(socket: {
  addEventListener: (type: string, listener: (event: any) => void) => void;
}) {
  const queue: RealtimeMessage[] = [];
  const waiters: Array<{
    predicate: (message: RealtimeMessage) => boolean;
    reject: (error: Error) => void;
    resolve: (message: RealtimeMessage) => void;
    timeout: ReturnType<typeof setTimeout>;
  }> = [];

  socket.addEventListener("message", (event: { data: string }) => {
    const payload = JSON.parse(event.data) as RealtimeMessage;
    const waiterIndex = waiters.findIndex((waiter) => waiter.predicate(payload));

    if (waiterIndex >= 0) {
      const waiter = waiters.splice(waiterIndex, 1)[0];
      clearTimeout(waiter.timeout);
      waiter.resolve(payload);
      return;
    }

    queue.push(payload);
  });

  return {
    async next(predicate: (message: RealtimeMessage) => boolean, timeoutMs = 5_000) {
      const existingIndex = queue.findIndex(predicate);
      if (existingIndex >= 0) {
        return queue.splice(existingIndex, 1)[0];
      }

      return new Promise<RealtimeMessage>((resolve, reject) => {
        const timeout = setTimeout(() => {
          const waiterIndex = waiters.findIndex((waiter) => waiter.resolve === resolve);
          if (waiterIndex >= 0) {
            waiters.splice(waiterIndex, 1);
          }
          reject(new Error("Timed out waiting for a realtime message."));
        }, timeoutMs);

        waiters.push({
          predicate,
          reject,
          resolve,
          timeout,
        });
      });
    },
  };
}

describe("Flaude API realtime", () => {
  it("rejects websocket subscriptions outside the caller workspace", async () => {
    const app = await createTestServer();
    const baseUrl = await listenTestServer(app);

    try {
      const ownerRegisterResponse = await app.inject({
        method: "POST",
        payload: {
          deviceId: "device_realtime_owner",
          email: "realtime-owner@example.com",
          name: "Realtime Owner",
          password: "mobile-first",
        },
        url: "/v1/auth/register",
      });
      const ownerBody = ownerRegisterResponse.json() as {
        currentWorkspaceId: string;
        project: { id: string };
        tokens: { accessToken: string };
      };

      const terminalSessionResponse = await app.inject({
        headers: {
          authorization: `Bearer ${ownerBody.tokens.accessToken}`,
          "idempotency-key": "realtime-owner-session-1",
        },
        method: "POST",
        payload: {
          projectId: ownerBody.project.id,
          title: "Owner session",
          workspaceId: ownerBody.currentWorkspaceId,
        },
        url: "/v1/terminal/sessions",
      });
      const terminalSessionBody = terminalSessionResponse.json() as {
        terminalSession: { id: string };
      };

      const outsiderRegisterResponse = await app.inject({
        method: "POST",
        payload: {
          deviceId: "device_realtime_outsider",
          email: "realtime-outsider@example.com",
          name: "Realtime Outsider",
          password: "mobile-first",
        },
        url: "/v1/auth/register",
      });
      const outsiderBody = outsiderRegisterResponse.json() as {
        tokens: { accessToken: string };
      };

      const socket = await openRealtimeSocket(baseUrl, outsiderBody.tokens.accessToken);
      const inbox = createRealtimeInbox(socket);

      try {
        socket.send(
          JSON.stringify({
            entityId: terminalSessionBody.terminalSession.id,
            entityType: "terminal_session",
            type: "subscribe",
          }),
        );

        await expect(
          inbox.next((message) => message.type === "error"),
        ).resolves.toMatchObject({
          code: "workspace_forbidden",
          requestId: expect.any(String),
          type: "error",
        });
      } finally {
        socket.close();
      }
    } finally {
      await closeTestServer(app);
    }
  });

  it("replays the missing terminal events from a cursor after reconnect", async () => {
    const app = await createTestServer();
    const baseUrl = await listenTestServer(app);

    try {
      const registerResponse = await app.inject({
        method: "POST",
        payload: {
          deviceId: "device_realtime_replay",
          email: "realtime-replay@example.com",
          name: "Realtime Replay",
          password: "mobile-first",
        },
        url: "/v1/auth/register",
      });
      const registerBody = registerResponse.json() as {
        currentWorkspaceId: string;
        project: { id: string };
        tokens: { accessToken: string };
      };

      const authHeaders = {
        authorization: `Bearer ${registerBody.tokens.accessToken}`,
      };

      const terminalSessionResponse = await app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "realtime-replay-session-1",
        },
        method: "POST",
        payload: {
          projectId: registerBody.project.id,
          title: "Replay session",
          workspaceId: registerBody.currentWorkspaceId,
        },
        url: "/v1/terminal/sessions",
      });
      const terminalSessionBody = terminalSessionResponse.json() as {
        terminalSession: { id: string };
      };

      const sendCommandResponse = await app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "realtime-replay-command-1",
        },
        method: "POST",
        payload: {
          command: "pwd",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      });
      const sendCommandBody = sendCommandResponse.json() as {
        job: { id: string };
      };

      await waitFor(async () => {
        const response = await app.inject({
          headers: authHeaders,
          method: "GET",
          url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}`,
        });
        const body = response.json() as {
          currentJob: { status: string } | null;
          terminalSession: { status: string };
        };
        return body.currentJob === null && body.terminalSession.status === "idle";
      }, 10_000);

      const terminalEventsResponse = await app.inject({
        headers: authHeaders,
        method: "GET",
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/events`,
      });
      const terminalEventsBody = terminalEventsResponse.json() as {
        events: Array<{ eventType: string; payload: Record<string, unknown>; seq: number }>;
      };

      const acceptedEvent = terminalEventsBody.events.find((event) => event.eventType === "terminal.command_accepted");
      expect(acceptedEvent).toBeTruthy();
      const expectedReplay = terminalEventsBody.events.filter((event) => event.seq > (acceptedEvent?.seq ?? -1));
      expect(expectedReplay.length).toBeGreaterThan(0);

      const socket = await openRealtimeSocket(baseUrl, registerBody.tokens.accessToken);
      const inbox = createRealtimeInbox(socket);

      try {
        socket.send(
          JSON.stringify({
            cursor: acceptedEvent?.seq ?? -1,
            entityId: terminalSessionBody.terminalSession.id,
            entityType: "terminal_session",
            type: "subscribe",
          }),
        );

        await expect(
          inbox.next((message) => message.type === "subscribed"),
        ).resolves.toMatchObject({
          key: `terminal_session:${terminalSessionBody.terminalSession.id}`,
          type: "subscribed",
        });

        const replayedEvents: Array<{ eventType: string; payload: Record<string, unknown>; seq: number }> = [];
        for (let index = 0; index < expectedReplay.length; index += 1) {
          const message = await inbox.next((candidate) => candidate.type === "event");
          replayedEvents.push(message.event as { eventType: string; payload: Record<string, unknown>; seq: number });
        }

        expect(replayedEvents.map((event) => event.seq)).toEqual(expectedReplay.map((event) => event.seq));
        expect(replayedEvents.map((event) => event.eventType)).toEqual(expectedReplay.map((event) => event.eventType));
        expect(
          replayedEvents.some(
            (event) =>
              event.eventType === "terminal.command_finished" &&
              event.payload.jobId === sendCommandBody.job.id,
          ),
        ).toBe(true);
      } finally {
        socket.close();
      }
    } finally {
      await closeTestServer(app);
    }
  });

  it("bounds per-socket subscriptions, validates cursors, and frees capacity after unsubscribe", async () => {
    const app = await createTestServer();
    const baseUrl = await listenTestServer(app);

    try {
      const registerResponse = await app.inject({
        method: "POST",
        payload: {
          deviceId: "device_realtime_limit",
          email: "realtime-limit@example.com",
          name: "Realtime Limit",
          password: "mobile-first",
        },
        url: "/v1/auth/register",
      });
      const registerBody = registerResponse.json() as {
        currentWorkspaceId: string;
        project: { id: string };
        tokens: { accessToken: string };
      };

      const authHeaders = {
        authorization: `Bearer ${registerBody.tokens.accessToken}`,
      };

      const terminalSessionIds: string[] = [];
      for (let index = 0; index < MAX_REALTIME_SUBSCRIPTIONS + 1; index += 1) {
        const response = await app.inject({
          headers: {
            ...authHeaders,
            "idempotency-key": `realtime-limit-session-${index}`,
          },
          method: "POST",
          payload: {
            projectId: registerBody.project.id,
            title: `Realtime tab ${String(index)}`,
            workspaceId: registerBody.currentWorkspaceId,
          },
          url: "/v1/terminal/sessions",
        });
        const body = response.json() as {
          terminalSession: { id: string };
        };
        terminalSessionIds.push(body.terminalSession.id);
      }

      const socket = await openRealtimeSocket(baseUrl, registerBody.tokens.accessToken);
      const inbox = createRealtimeInbox(socket);

      try {
        socket.send(
          JSON.stringify({
            cursor: 1.5,
            entityId: terminalSessionIds[0],
            entityType: "terminal_session",
            type: "subscribe",
          }),
        );
        await expect(
          inbox.next((message) => message.type === "error"),
        ).resolves.toMatchObject({
          code: "realtime_cursor_invalid",
          type: "error",
        });

        for (let index = 0; index < MAX_REALTIME_SUBSCRIPTIONS; index += 1) {
          socket.send(
            JSON.stringify({
              entityId: terminalSessionIds[index],
              entityType: "terminal_session",
              type: "subscribe",
            }),
          );
          await expect(
            inbox.next(
              (message) =>
                message.type === "subscribed" &&
                message.key === `terminal_session:${terminalSessionIds[index]}`,
            ),
          ).resolves.toMatchObject({
            key: `terminal_session:${terminalSessionIds[index]}`,
            type: "subscribed",
          });
        }

        socket.send(
          JSON.stringify({
            entityId: terminalSessionIds[MAX_REALTIME_SUBSCRIPTIONS],
            entityType: "terminal_session",
            type: "subscribe",
          }),
        );
        await expect(
          inbox.next((message) => message.type === "error"),
        ).resolves.toMatchObject({
          code: "realtime_subscription_limit",
          type: "error",
        });

        socket.send(
          JSON.stringify({
            entityId: terminalSessionIds[0],
            entityType: "terminal_session",
            type: "unsubscribe",
          }),
        );
        await expect(
          inbox.next(
            (message) =>
              message.type === "unsubscribed" &&
              message.key === `terminal_session:${terminalSessionIds[0]}`,
          ),
        ).resolves.toMatchObject({
          key: `terminal_session:${terminalSessionIds[0]}`,
          type: "unsubscribed",
        });

        socket.send(
          JSON.stringify({
            entityId: terminalSessionIds[MAX_REALTIME_SUBSCRIPTIONS],
            entityType: "terminal_session",
            type: "subscribe",
          }),
        );
        await expect(
          inbox.next(
            (message) =>
              message.type === "subscribed" &&
              message.key === `terminal_session:${terminalSessionIds[MAX_REALTIME_SUBSCRIPTIONS]}`,
          ),
        ).resolves.toMatchObject({
          key: `terminal_session:${terminalSessionIds[MAX_REALTIME_SUBSCRIPTIONS]}`,
          type: "subscribed",
        });
      } finally {
        socket.close();
      }
    } finally {
      await closeTestServer(app);
    }
  }, 20_000);

  it("replays terminal backlog across multiple reconnecting sockets for the same session", async () => {
    const app = await createTestServer();
    const baseUrl = await listenTestServer(app);

    try {
      const registerResponse = await app.inject({
        method: "POST",
        payload: {
          deviceId: "device_realtime_multisocket",
          email: "realtime-multisocket@example.com",
          name: "Realtime Multisocket",
          password: "mobile-first",
        },
        url: "/v1/auth/register",
      });
      const registerBody = registerResponse.json() as {
        currentWorkspaceId: string;
        project: { id: string };
        tokens: { accessToken: string };
      };

      const authHeaders = {
        authorization: `Bearer ${registerBody.tokens.accessToken}`,
      };

      const terminalSessionResponse = await app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "realtime-multisocket-session-1",
        },
        method: "POST",
        payload: {
          projectId: registerBody.project.id,
          title: "Storm replay session",
          workspaceId: registerBody.currentWorkspaceId,
        },
        url: "/v1/terminal/sessions",
      });
      const terminalSessionBody = terminalSessionResponse.json() as {
        terminalSession: { id: string };
      };

      const sendCommandResponse = await app.inject({
        headers: {
          ...authHeaders,
          "idempotency-key": "realtime-multisocket-command-1",
        },
        method: "POST",
        payload: {
          command: "pwd",
        },
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/commands`,
      });
      expect(sendCommandResponse.statusCode).toBe(200);

      await waitFor(async () => {
        const response = await app.inject({
          headers: authHeaders,
          method: "GET",
          url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}`,
        });
        const body = response.json() as {
          terminalSession: { currentJobId: string | null; status: string };
        };

        return body.terminalSession.currentJobId === null && body.terminalSession.status === "idle";
      }, 10_000);

      const terminalEventsResponse = await app.inject({
        headers: authHeaders,
        method: "GET",
        url: `/v1/terminal/sessions/${terminalSessionBody.terminalSession.id}/events`,
      });
      expect(terminalEventsResponse.statusCode).toBe(200);
      const terminalEventsBody = terminalEventsResponse.json() as {
        events: Array<{ eventType: string; seq: number }>;
      };
      const acceptedEvent = terminalEventsBody.events.find((event) => event.eventType === "terminal.command_accepted");
      expect(acceptedEvent?.seq).toBeTypeOf("number");

      const sockets = await Promise.all(
        Array.from({ length: 4 }, () => openRealtimeSocket(baseUrl, registerBody.tokens.accessToken)),
      );
      const inboxes = sockets.map((socket) => createRealtimeInbox(socket));

      try {
        await Promise.all(
          sockets.map((socket, index) => {
            socket.send(
              JSON.stringify({
                cursor: acceptedEvent?.seq ?? -1,
                entityId: terminalSessionBody.terminalSession.id,
                entityType: "terminal_session",
                type: "subscribe",
              }),
            );

            return expect(
              inboxes[index].next(
                (message) =>
                  message.type === "subscribed" &&
                  message.key === `terminal_session:${terminalSessionBody.terminalSession.id}`,
              ),
            ).resolves.toMatchObject({
              key: `terminal_session:${terminalSessionBody.terminalSession.id}`,
              type: "subscribed",
            });
          }),
        );

        const replayedMessages = await Promise.all(
          inboxes.map((inbox) =>
            inbox.next(
              (message) =>
                message.type === "event" &&
                message.event?.entityId === terminalSessionBody.terminalSession.id &&
                message.event?.eventType === "terminal.command_finished",
            ),
          ),
        );

        for (const message of replayedMessages) {
          expect(message).toMatchObject({
            event: {
              entityId: terminalSessionBody.terminalSession.id,
              entityType: "terminal_session",
              eventType: "terminal.command_finished",
              payload: {
                status: "succeeded",
              },
            },
            type: "event",
          });
        }
      } finally {
        sockets.forEach((socket) => socket.close());
      }
    } finally {
      await closeTestServer(app);
    }
  }, 20_000);
});
