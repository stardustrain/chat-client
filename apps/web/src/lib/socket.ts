export type ConnectionStatus = "connecting" | "connected" | "error" | "disconnected";

export interface ConnectionState {
  status: ConnectionStatus;
  detail: string | null;
}

export interface InboundEvent {
  type: string;
  [key: string]: unknown;
}

export interface ChatMessageEvent extends InboundEvent {
  type: "message";
  text: string;
  sender?: string;
}

export function isMessageEvent(event: InboundEvent): event is ChatMessageEvent {
  return event.type === "message" && typeof (event as { text?: unknown }).text === "string";
}

function wsUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

type StateListener = (state: ConnectionState) => void;
type EventListener = (event: InboundEvent) => void;

const LOST_CONNECTION =
  "The connection to the event service was lost. Reconnect to keep receiving updates.";
const DISCONNECTED = "Disconnected from the event service. Reconnect to keep receiving updates.";

export class ChatSocket {
  private socket: WebSocket | null = null;
  private state: ConnectionState = { status: "disconnected", detail: null };
  private hadError = false;
  private stateListeners = new Set<StateListener>();
  private eventListeners = new Set<EventListener>();

  get connectionState(): ConnectionState {
    return this.state;
  }

  connect(): void {
    // One live socket per tab: ignore clicks while a socket is live.
    if (this.socket !== null) {
      return;
    }

    const socket = new WebSocket(wsUrl());
    this.socket = socket;
    this.hadError = false;
    this.update("connecting", null);

    socket.onopen = () => {
      if (socket !== this.socket) {
        return;
      }
      this.update("connected", null);
    };

    socket.onmessage = (message: MessageEvent) => {
      if (socket !== this.socket) {
        return;
      }
      const event = parseEvent(message.data);
      if (event === null) {
        return;
      }
      for (const listener of this.eventListeners) {
        listener(event);
      }
    };

    socket.onerror = () => {
      if (socket !== this.socket) {
        return;
      }
      this.hadError = true;
    };

    socket.onclose = (event: CloseEvent) => {
      if (socket !== this.socket) {
        return;
      }
      this.socket = null;
      if (this.hadError || event.code === 1006 || !event.wasClean) {
        this.update("error", LOST_CONNECTION);
      } else {
        this.update("disconnected", DISCONNECTED);
      }
    };
  }

  retry(): void {
    this.closeCurrent();
    this.connect();
  }

  dispose(): void {
    this.closeCurrent();
    if (this.state.status !== "disconnected") {
      this.update("disconnected", null);
    }
  }

  onState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onEvent(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  private closeCurrent(): void {
    const socket = this.socket;
    if (socket === null) {
      return;
    }
    this.socket = null;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try {
      socket.close();
    } catch {
      // The socket may already be closed.
    }
  }

  private update(status: ConnectionStatus, detail: string | null): void {
    this.state = { status, detail };
    for (const listener of this.stateListeners) {
      listener(this.state);
    }
  }
}

function parseEvent(data: string): InboundEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const candidate = parsed as Record<string, unknown>;
  if (typeof candidate.type !== "string" || candidate.type.length === 0) {
    return null;
  }
  return candidate as InboundEvent;
}

let shared: ChatSocket | null = null;

export function sharedChatSocket(): ChatSocket {
  if (shared === null) {
    shared = new ChatSocket();
  }
  return shared;
}
