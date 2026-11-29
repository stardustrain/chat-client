import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "redis";

export const CHAT_SERVER_PORT = 8080;
export const EDS_PORT = 8081;
export const EDS_REDIS_ADDR = "127.0.0.1:26379";
export const EDS_REDIS_URL = `redis://${EDS_REDIS_ADDR}`;
export const CHAT_SERVER_URL = `http://127.0.0.1:${CHAT_SERVER_PORT}`;
// Isolated test database provisioned for this e2e run (port 25432).
export const CHAT_DATABASE_URL =
  "postgres://it:it@127.0.0.1:25432/builder_lou10_1795967691?sslmode=disable";

const stateFile = path.join(os.tmpdir(), "chat-client-e2e-state.json");

export interface ServerInfo {
  pid: number;
  binary: string;
  cwd: string;
  env: Record<string, string>;
}

export interface E2EState {
  chatServer: ServerInfo;
  eds: ServerInfo;
}

export function readState(): E2EState {
  return JSON.parse(fs.readFileSync(stateFile, "utf8")) as E2EState;
}

export function writeState(state: E2EState): void {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

export async function waitForHttp(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      await res.body?.cancel();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error(`Timed out waiting for ${url}`);
}

export function spawnServer(info: ServerInfo): void {
  const child = spawn(info.binary, [], {
    cwd: info.cwd,
    env: { ...process.env, ...info.env },
    stdio: "ignore",
    detached: true,
  });
  child.unref();
  info.pid = child.pid ?? -1;
}

export function stopServer(info: ServerInfo): void {
  if (info.pid > 0) {
    try {
      process.kill(info.pid, "SIGTERM");
    } catch {
      // Already stopped.
    }
  }
}

export function stopChatServer(): void {
  stopServer(readState().chatServer);
}

export function stopEds(): void {
  stopServer(readState().eds);
}

export async function startChatServer(): Promise<void> {
  const state = readState();
  spawnServer(state.chatServer);
  writeState(state);
  await waitForHttp(`${CHAT_SERVER_URL}/me`);
}

export async function startEds(): Promise<void> {
  const state = readState();
  spawnServer(state.eds);
  writeState(state);
  await waitForHttp(`http://127.0.0.1:${EDS_PORT}/ws`);
}

export async function listConnectionIds(userId: string): Promise<string[]> {
  const client = createClient({ url: EDS_REDIS_URL });
  await client.connect();
  try {
    return await client.sMembers(`eds:user:${userId}`);
  } finally {
    await client.quit();
  }
}

export async function flushEdsRedis(): Promise<void> {
  const client = createClient({ url: EDS_REDIS_URL });
  await client.connect();
  try {
    await client.flushDb();
  } finally {
    await client.quit();
  }
}
