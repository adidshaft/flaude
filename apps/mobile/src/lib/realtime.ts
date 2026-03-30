import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useSessionStore } from "../state/session";
import {
  buildRealtimeSocketUrl,
  getReconnectDelayMs,
  mergeRealtimeEvents,
  parseRealtimeEvent,
  type RealtimeEntityType,
  type RealtimeEvent,
} from "./realtime-core";

export type RealtimeStatus = "idle" | "connecting" | "connected" | "reconnecting" | "offline";

export type RealtimeSubscriptionOptions = {
  enabled?: boolean;
  initialCursor?: number;
  maxEvents?: number;
  onEvent?: (event: RealtimeEvent) => void;
};

export function useRealtimeSubscription(
  entityType: RealtimeEntityType,
  entityId: string | null,
  options: RealtimeSubscriptionOptions = {},
) {
  const { accessToken, apiBaseUrl } = useSessionStore((state) => ({
    accessToken: state.accessToken,
    apiBaseUrl: state.apiBaseUrl,
  }));
  const [events, setEvents] = useState<RealtimeEvent[]>([]);
  const [status, setStatus] = useState<RealtimeStatus>("idle");
  const onEventRef = useRef(options.onEvent);
  const cursorRef = useRef(options.initialCursor ?? -1);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState ?? "active");
  const enabled = options.enabled ?? true;
  const maxEvents = options.maxEvents ?? 250;

  useEffect(() => {
    onEventRef.current = options.onEvent;
  }, [options.onEvent]);

  useEffect(() => {
    setEvents([]);
    cursorRef.current = options.initialCursor ?? -1;
    attemptRef.current = 0;
    setStatus(enabled && entityId && accessToken ? "connecting" : "idle");
  }, [accessToken, enabled, entityId, entityType, options.initialCursor]);

  useEffect(() => {
    if (!enabled || !entityId || !accessToken) {
      setStatus("idle");
      return undefined;
    }

    let cancelled = false;

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const closeSocket = () => {
      if (socketRef.current) {
        const socket = socketRef.current;
        socketRef.current = null;
        try {
          socket.close();
        } catch {
          // Ignore close errors during lifecycle transitions.
        }
      }
    };

    const scheduleReconnect = () => {
      if (cancelled || appStateRef.current !== "active") {
        return;
      }

      clearReconnectTimer();
      const delay = getReconnectDelayMs(attemptRef.current);
      attemptRef.current += 1;
      setStatus("reconnecting");
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (cancelled || appStateRef.current !== "active") {
        return;
      }

      clearReconnectTimer();
      closeSocket();

      const nextStatus = attemptRef.current === 0 ? "connecting" : "reconnecting";
      setStatus(nextStatus);

      const socket = new WebSocket(buildRealtimeSocketUrl(apiBaseUrl, accessToken));
      socketRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          return;
        }

        attemptRef.current = 0;
        setStatus("connected");
        socket.send(
          JSON.stringify({
            cursor: cursorRef.current,
            entityId,
            entityType,
            type: "subscribe",
          }),
        );
      };

      socket.onmessage = (messageEvent) => {
        if (cancelled) {
          return;
        }

        let payload: { event?: unknown; type?: string };
        try {
          payload = JSON.parse(String(messageEvent.data)) as { event?: unknown; type?: string };
        } catch {
          return;
        }

        if (payload.type === "event") {
          const event = parseRealtimeEvent(payload.event);
          if (!event || event.entityId !== entityId || event.entityType !== entityType) {
            return;
          }

          cursorRef.current = Math.max(cursorRef.current, event.seq);
          setEvents((current) => mergeRealtimeEvents(current, event, maxEvents));
          onEventRef.current?.(event);
        }
      };

      socket.onerror = () => {
        if (!cancelled) {
          setStatus("offline");
        }
      };

      socket.onclose = () => {
        if (cancelled) {
          return;
        }

        socketRef.current = null;
        if (appStateRef.current !== "active") {
          setStatus("idle");
          return;
        }

        scheduleReconnect();
      };
    };

    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      appStateRef.current = nextState;
      if (nextState === "active") {
        attemptRef.current = 0;
        void connect();
        return;
      }

      clearReconnectTimer();
      closeSocket();
      setStatus("idle");
    });

    void connect();

    return () => {
      cancelled = true;
      clearReconnectTimer();
      closeSocket();
      appStateSubscription.remove();
    };
  }, [accessToken, apiBaseUrl, enabled, entityId, entityType, maxEvents]);

  return useMemo(
    () => ({
      cursor: cursorRef.current,
      events,
      latest: events.at(-1) ?? null,
      status,
    }),
    [events, status],
  );
}
