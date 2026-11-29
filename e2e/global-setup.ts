import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  CHAT_DATABASE_URL,
  CHAT_SERVER_URL,
  EDS_PORT,
  EDS_REDIS_URL,
  spawnServer,
  stopServer,
  waitForHttp,
  writeState,
  type E2EState,
} from "./infra";
import { createClient } from "redis";

// Prebuilt by the coordinator against the isolated test database.
const chatServerBinary =
  process.env.CHAT_SERVER_BIN ??
  "/var/folders/98/kzgvblvd4wn1r1p46s3zrmr80000gn/T/tmp.fzVgwX5Asj/chat-server";
const chatServerDir = process.env.CHAT_SERVER_DIR ?? "/Users/lucashan/workspace/chat-server/server";
const edsDir =
  process.env.EDS_DIR ??
  "/Users/lucashan/orca/workspaces/event-delivery-system/lou-8-websocket-sessions/examples/ws-sessions";

function compose(dir: string, service: string): void {
  execFileSync("docker", ["compose", "up", "-d", "--wait", service], {
    cwd: dir,
    stdio: "inherit",
  });
}

function buildGo(dir: string, outFile: string): void {
  execFileSync("go", ["build", "-o", outFile, "./cmd/server"], {
    cwd: dir,
    stdio: "inherit",
  });
}

async function waitUntilRedisReady(url: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const client = createClient({ url });
    try {
      await client.connect();
      await client.quit();
      return;
    } catch {
      client.destroy();
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`Timed out waiting for Redis at ${url}`);
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  const binDir = path.join(os.tmpdir(), "chat-client-e2e", "bin");
  fs.mkdirSync(binDir, { recursive: true });

  compose(edsDir, "it-redis");

  const edsBinary = path.join(binDir, "eds-ws-sessions");
  buildGo(edsDir, edsBinary);

  await waitUntilRedisReady(EDS_REDIS_URL);
  const redis = createClient({ url: EDS_REDIS_URL });
  await redis.connect();
  await redis.flushDb();
  await redis.quit();

  const state: E2EState = {
    chatServer: {
      pid: -1,
      binary: chatServerBinary,
      cwd: chatServerDir,
      env: {
        ADDR: "127.0.0.1:8080",
        DATABASE_URL: CHAT_DATABASE_URL,
        MIGRATIONS: path.join(chatServerDir, "migrations"),
      },
    },
    eds: {
      pid: -1,
      binary: edsBinary,
      cwd: edsDir,
      env: {
        ADDR: `127.0.0.1:${EDS_PORT}`,
        REDIS_ADDR: "127.0.0.1:26379",
        CHAT_BASE_URL: CHAT_SERVER_URL,
        COOKIE_NAME: "session",
        EDS_INSTANCE_ID: "eds-e2e",
      },
    },
  };

  spawnServer(state.chatServer);
  await waitForHttp(`${CHAT_SERVER_URL}/me`);
  spawnServer(state.eds);
  await waitForHttp(`http://127.0.0.1:${EDS_PORT}/ws`);
  writeState(state);

  return async () => {
    stopServer(state.chatServer);
    stopServer(state.eds);
  };
}
