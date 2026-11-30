import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "redis";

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
  chatServerPort: number;
  edsPort: number;
  redisPort: number;
  containers: string[];
}

export function readState(): E2EState {
  return JSON.parse(fs.readFileSync(stateFile, "utf8")) as E2EState;
}

export function writeState(state: E2EState): void {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

export function removeState(): void {
  try {
    fs.unlinkSync(stateFile);
  } catch {
    // No state file.
  }
}

export function stateRedisUrl(): string {
  return `redis://127.0.0.1:${readState().redisPort}`;
}

export function stateChatServerUrl(): string {
  const state = readState();
  return `http://127.0.0.1:${state.chatServerPort}`;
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
  await waitForHttp(`${stateChatServerUrl()}/me`);
}

export async function startEds(): Promise<void> {
  const state = readState();
  spawnServer(state.eds);
  writeState(state);
  await waitForHttp(`http://127.0.0.1:${state.edsPort}/ws`);
}

export async function listConnectionIds(userId: string): Promise<string[]> {
  const client = createClient({ url: stateRedisUrl() });
  await client.connect();
  try {
    return await client.sMembers(`eds:user:${userId}`);
  } finally {
    await client.quit();
  }
}
