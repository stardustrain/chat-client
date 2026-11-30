import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { sharedChatSocket, type ConnectionState, type InboundEvent } from "@/lib/socket";
import { meQueryOptions } from "@/lib/query";

export interface RetryResult {
  ok: boolean;
  error: unknown;
}

export function useChatConnection() {
  const socket = sharedChatSocket();
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<ConnectionState>(() => socket.connectionState);
  const [events, setEvents] = useState<InboundEvent[]>([]);

  useEffect(() => {
    const offState = socket.onState(setConnection);
    const offEvent = socket.onEvent((event: InboundEvent) => {
      if (event.type === "session") {
        return;
      }
      setEvents((previous) => [...previous, event]);
    });

    socket.connect();

    return () => {
      offState();
      offEvent();
      socket.dispose();
    };
  }, [socket]);

  const retryConnection = useCallback(async (): Promise<RetryResult> => {
    // Manual reconnect always re-validates the session first.
    try {
      await queryClient.fetchQuery({
        ...meQueryOptions,
        staleTime: 0,
      });
    } catch (error) {
      return { ok: false, error };
    }
    socket.retry();
    return { ok: true, error: null };
  }, [queryClient, socket]);

  return { socket, connection, events, retryConnection };
}
