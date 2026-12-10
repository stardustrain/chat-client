import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ChatSocket, isMessageEvent } from "./socket";

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number; wasClean: boolean }) => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.onopen?.();
  }

  receive(data: string): void {
    this.onmessage?.({ data });
  }

  fail(): void {
    this.onerror?.();
    this.onclose?.({ code: 1006, wasClean: false });
  }

  cleanClose(code = 1000): void {
    this.onclose?.({ code, wasClean: true });
  }
}

describe("ChatSocket", () => {
  let socket: ChatSocket;

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.stubGlobal("window", {
      location: { protocol: "http:", host: "localhost:5173" },
    });
    socket = new ChatSocket();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("connects to same-origin /ws and reports connecting until open", () => {
    socket.connect();
    const wire = FakeWebSocket.instances[0];

    expect(wire.url).toBe("ws://localhost:5173/ws");
    expect(socket.connectionState.status).toBe("connecting");

    wire.open();
    expect(socket.connectionState.status).toBe("connected");
  });

  it("reports error after a failed connection", () => {
    socket.connect();
    const wire = FakeWebSocket.instances[0];
    wire.fail();
    expect(socket.connectionState.status).toBe("error");
    expect(socket.connectionState.detail).toMatch(/event service/);
  });

  it("reports disconnected after a clean server close", () => {
    socket.connect();
    const wire = FakeWebSocket.instances[0];
    wire.open();
    wire.cleanClose();
    expect(socket.connectionState.status).toBe("disconnected");
  });

  it("ignores a second connect while a socket is live", () => {
    socket.connect();
    socket.connect();
    socket.connect();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("closes the old socket and opens exactly one new socket on retry", () => {
    socket.connect();
    const first = FakeWebSocket.instances[0];
    first.open();

    socket.retry();
    expect(first.closed).toBe(true);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(socket.connectionState.status).toBe("connecting");
  });

  it("ignores late events from a replaced socket", () => {
    socket.connect();
    const first = FakeWebSocket.instances[0];
    first.open();

    const queuedOpen = first.onopen!;
    const queuedMessage = first.onmessage!;
    const queuedClose = first.onclose!;
    const queuedError = first.onerror!;
    const onEvent = vi.fn();
    socket.onEvent(onEvent);
    socket.retry();
    queuedOpen();
    expect(socket.connectionState.status).toBe("connecting");
    const second = FakeWebSocket.instances[1];
    second.open();
    queuedMessage({ data: JSON.stringify({ type: "message", text: "old" }) });
    queuedError();
    queuedClose({ code: 1006, wasClean: false });
    expect(socket.connectionState.status).toBe("connected");
    second.receive(JSON.stringify({ type: "message", text: "current" }));
    expect(onEvent.mock.calls).toEqual([[{ type: "message", text: "current" }]]);
    second.cleanClose();
    expect(socket.connectionState.status).toBe("disconnected");
  });

  it("dispose closes the socket and detaches all handlers", () => {
    socket.connect();
    const wire = FakeWebSocket.instances[0];
    wire.open();

    socket.dispose();
    expect(wire.closed).toBe(true);
    expect(wire.onopen).toBeNull();
    expect(wire.onmessage).toBeNull();
    expect(wire.onerror).toBeNull();
    expect(wire.onclose).toBeNull();
    expect(socket.connectionState.status).toBe("disconnected");
  });

  it("dispose then connect opens a fresh socket", () => {
    socket.connect();
    const first = FakeWebSocket.instances[0];
    socket.dispose();
    socket.connect();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(first.closed).toBe(true);
  });

  it("dispatches valid JSON frames and ignores invalid ones", () => {
    const received: unknown[] = [];
    const off = socket.onEvent((event) => received.push(event));
    socket.connect();
    const wire = FakeWebSocket.instances[0];

    wire.receive(JSON.stringify({ type: "message", text: "hello" }));
    wire.receive("not json");
    wire.receive("[1, 2, 3]");
    wire.receive(JSON.stringify({ type: "" }));
    wire.receive(JSON.stringify({ text: "no type" }));

    expect(received).toEqual([{ type: "message", text: "hello" }]);
    off();
    wire.receive(JSON.stringify({ type: "message", text: "after off" }));
    expect(received).toHaveLength(1);
  });

  it("notifies state listeners on transitions", () => {
    const seen: string[] = [];
    const off = socket.onState((state) => seen.push(state.status));
    socket.connect();
    const wire = FakeWebSocket.instances[0];
    wire.open();
    wire.fail();
    off();
    expect(seen).toEqual(["connecting", "connected", "error"]);
  });
});

describe("isMessageEvent", () => {
  it("accepts events with a string text field", () => {
    expect(isMessageEvent({ type: "message", text: "hi" })).toBe(true);
    expect(isMessageEvent({ type: "message", text: 42 })).toBe(false);
    expect(isMessageEvent({ type: "other", text: "hi" })).toBe(false);
  });
});
