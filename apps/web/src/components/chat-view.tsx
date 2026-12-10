import { useRef, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { MessageSquareIcon } from "lucide-react";

import { useChatConnection, type RetryResult } from "@/hooks/use-chat-connection";
import { meQueryOptions } from "@/lib/query";
import { isMessageEvent, type ConnectionState, type InboundEvent } from "@/lib/socket";
import { ConnectionStatusPill } from "./connection-status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Message, MessageContent, MessageHeader } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerContent } from "@/components/ui/marker";

export function ChatView() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const { connection, events, retryConnection } = useChatConnection();
  const retryInFlight = useRef(false);
  const [retrying, setRetrying] = useState(false);

  const onRetry = async (): Promise<RetryResult> => {
    if (retryInFlight.current) {
      return { ok: true, error: null };
    }
    retryInFlight.current = true;
    setRetrying(true);
    try {
      return await retryConnection();
    } finally {
      retryInFlight.current = false;
      setRetrying(false);
    }
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="shrink-0 text-base font-semibold">Chat</h1>
          <ConnectionStatusPill connection={connection} retrying={retrying} onRetry={onRetry} />
        </div>
        <Badge
          data-testid="user-id"
          variant="secondary"
          className="max-w-44 truncate"
          title={me.userId}
        >
          {me.userId}
        </Badge>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="flex-1">
            <MessageScrollerViewport>
              <MessageScrollerContent>
                {events.length === 0 ? (
                  <EmptyFeed connection={connection} />
                ) : (
                  events.map((event, index) => (
                    <EventRow key={`event-${index}`} index={index} event={event} />
                  ))
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      </main>
    </div>
  );
}

interface EmptyFeedProps {
  connection: ConnectionState;
}

function EmptyFeed({ connection }: EmptyFeedProps) {
  const status = connection.status;

  return (
    <MessageScrollerItem className="flex min-h-full items-center justify-center p-6">
      {status === "connected" ? (
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <MessageSquareIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium">No messages yet</p>
          <p className="text-sm text-muted-foreground">
            You're connected. Messages will appear here as they're delivered.
          </p>
        </div>
      ) : (
        <Alert
          variant={status === "error" ? "destructive" : "default"}
          className="w-full max-w-sm text-center"
        >
          <AlertTitle>
            {status === "connecting"
              ? "Connecting…"
              : status === "error"
                ? "Connection failed"
                : "Disconnected"}
          </AlertTitle>
          <AlertDescription>
            {status === "connecting"
              ? "Opening a connection to the event service."
              : connection.detail}
          </AlertDescription>
        </Alert>
      )}
    </MessageScrollerItem>
  );
}

interface EventRowProps {
  index: number;
  event: InboundEvent;
}

function EventRow({ index, event }: EventRowProps) {
  if (isMessageEvent(event)) {
    return (
      <MessageScrollerItem messageId={`event-${index}`} scrollAnchor={false}>
        <Message align="start">
          <MessageContent>
            {typeof event.sender === "string" && event.sender.length > 0 && (
              <MessageHeader>{event.sender}</MessageHeader>
            )}
            <Bubble variant="secondary" align="start">
              <BubbleContent>{event.text}</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
      </MessageScrollerItem>
    );
  }

  return (
    <MessageScrollerItem messageId={`event-${index}`}>
      <Marker variant="default">
        <MarkerContent>
          Event: {event.type}
          {typeof event.detail === "string" && event.detail.length > 0 ? ` — ${event.detail}` : ""}
        </MarkerContent>
      </Marker>
    </MessageScrollerItem>
  );
}
