import { createServer } from "node:net";
import type { AddressInfo } from "node:net";

export async function testPorts(): Promise<{ web: number; chat: number; eds: number }> {
  // Playwright evaluates its config again in workers. They inherit the runner's selection.
  const inherited = process.env.CHAT_E2E_PORTS;
  if (inherited) return JSON.parse(inherited);

  const listeners = [];
  try {
    for (let i = 0; i < 3; i++) {
      const server = createServer();
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      listeners.push(server);
    }
    const [web, chat, eds] = listeners.map((server) => (server.address() as AddressInfo).port);
    const ports = { web, chat, eds };
    process.env.CHAT_E2E_PORTS = JSON.stringify(ports);
    return ports;
  } finally {
    await Promise.all(
      listeners.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
    );
  }
}
