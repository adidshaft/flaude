import { useEffect, useMemo, useState } from "react";
import { useSessionStore } from "../state/session";

type EventEnvelope = {
  event: {
    createdAt: string;
    entityId: string;
    entityType: "chat_session" | "job" | "notification";
    eventType: string;
    payload: Record<string, unknown>;
    seq: number;
  };
  type: "event";
};

export function useRealtimeSubscription(
  entityType: "chat_session" | "job" | "notification",
  entityId: string | null,
) {
  const { accessToken, apiBaseUrl } = useSessionStore((state) => ({
    accessToken: state.accessToken,
    apiBaseUrl: state.apiBaseUrl,
  }));
  const [events, setEvents] = useState<EventEnvelope["event"][]>([]);
  const [status, setStatus] = useState<"idle" | "connecting" | "connected" | "offline">("idle");

  useEffect(() => {
    if (!entityId || !accessToken) {
      return;
    }

    const wsUrl = apiBaseUrl.replace(/^http/, "ws").replace(/\/$/, "");
    const socket = new WebSocket(`${wsUrl}/v1/realtime?accessToken=${encodeURIComponent(accessToken)}`);
    setStatus("connecting");

    socket.onopen = () => {
      setStatus("connected");
      socket.send(
        JSON.stringify({
          cursor: -1,
          entityId,
          entityType,
          type: "subscribe",
        }),
      );
    };

    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data) as { event?: EventEnvelope["event"]; type?: string };
      if (payload.type === "event" && payload.event) {
        setEvents((current) => [...current, payload.event!]);
      }
    };

    socket.onerror = () => {
      setStatus("offline");
    };

    socket.onclose = () => {
      setStatus("offline");
    };

    return () => {
      socket.close();
    };
  }, [accessToken, apiBaseUrl, entityId, entityType]);

  return useMemo(
    () => ({
      events,
      latest: events.at(-1) ?? null,
      status,
    }),
    [events, status],
  );
}
