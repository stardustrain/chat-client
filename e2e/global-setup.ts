import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { testPorts } from "./ports.ts";

import {
  readState,
  spawnServer,
  stopServer,
  waitForHttp,
  writeState,
  type E2EState,
} from "./infra.ts";

/**
 * The browser checks run against the real integration targets, built from
 * local checkouts. Point these at your checkouts:
 *
 *   CHAT_SERVER_DIR  chat-server repo root (must contain server/go.mod)
 *   EDS_DIR          EDS checkout's examples/ws-sessions directory (go module)
 *
 * Each run owns its temporary directory, binaries, ports and containers.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const chatServerDir = process.env.CHAT_SERVER_DIR;
  const edsDir = process.env.EDS_DIR;
  if (!chatServerDir || !edsDir) {
    throw new Error(
      "CHAT_SERVER_DIR (chat-server repo root) and EDS_DIR (EDS " +
        "examples/ws-sessions directory) must be set to run the browser checks.",
    );
  }
  const chatModuleDir = path.join(chatServerDir, "server");
  assertGoModule(chatModuleDir, "chat-server checkout");
  assertGoModule(edsDir, "EDS examples/ws-sessions checkout");
  const ports = await testPorts();
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat-client-e2e-"));
  process.env.CHAT_E2E_DIR = binDir;
  const containers: string[] = [];
  let state: E2EState | undefined;
  try {
    const pg = await startPostgres(containers);
    const redis = await startRedis(containers);
    const { chat: chatServerPort, eds: edsPort } = ports;

    const chatBinary = path.join(binDir, "chat-server");
    buildGo(chatModuleDir, chatBinary);
    const edsBinary = path.join(binDir, "eds-ws-sessions");
    buildGo(edsDir, edsBinary);

    state = {
      chatServer: {
        pid: -1,
        binary: chatBinary,
        cwd: chatModuleDir,
        env: {
          ADDR: `127.0.0.1:${chatServerPort}`,
          DATABASE_URL: `postgres://app:app@127.0.0.1:${pg.port}/chat?sslmode=disable`,
          MIGRATIONS: path.join(chatModuleDir, "migrations"),
        },
      },
      eds: {
        pid: -1,
        binary: edsBinary,
        cwd: edsDir,
        env: {
          ADDR: `127.0.0.1:${edsPort}`,
          REDIS_ADDR: `127.0.0.1:${redis.port}`,
          CHAT_BASE_URL: `http://127.0.0.1:${chatServerPort}`,
          COOKIE_NAME: "session",
          EDS_INSTANCE_ID: "eds-e2e",
        },
      },
      chatServerPort,
      edsPort,
      redisPort: redis.port,
      containers,
    };

    spawnServer(state.chatServer);
    await waitForHttp(`http://127.0.0.1:${chatServerPort}/me`);
    spawnServer(state.eds);
    await waitForHttp(`http://127.0.0.1:${edsPort}/ws`);
    writeState(state);
  } catch (error) {
    teardown(state, containers, binDir);
    throw error;
  }

  return async () => {
    teardown(state, containers, binDir);
  };
}

function teardown(state: E2EState | undefined, containers: string[], binDir: string): void {
  // The spec may have restarted the servers during the run, so the live PIDs
  // are the ones in the state file, not the original spawn PIDs.
  let current = state;
  try {
    current = readState();
  } catch {
    // No state file; fall back to the in-memory state.
  }
  if (current) {
    stopServer(current.chatServer);
    stopServer(current.eds);
  }
  fs.rmSync(binDir, { recursive: true, force: true });
  for (const name of containers) {
    try {
      execFileSync("docker", ["rm", "-fv", name], { stdio: "ignore" });
    } catch {
      // Container already gone.
    }
  }
}

function assertGoModule(dir: string, label: string): void {
  if (!fs.existsSync(path.join(dir, "go.mod"))) {
    throw new Error(`${label} at ${dir} does not look like a Go module (missing go.mod)`);
  }
}

function buildGo(dir: string, outFile: string): void {
  execFileSync("go", ["build", "-o", outFile, "./cmd/server"], {
    cwd: dir,
    stdio: "inherit",
  });
}

interface NamedPort {
  name: string;
  port: number;
}

function publishedPort(name: string, containerPort: number): number {
  const out = execFileSync("docker", ["port", name, `${containerPort}/tcp`], {
    encoding: "utf8",
  });
  const match = out.trim().split("\n")[0]?.trim().split(":").pop();
  if (!match) {
    throw new Error(`Could not read published port for container ${name}`);
  }
  const port = Number(match);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Could not parse published port for container ${name}`);
  }
  return port;
}

async function waitUntil(what: string, probe: () => boolean): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (probe()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function startPostgres(containers: string[]): Promise<NamedPort> {
  const name = uniqueContainerName("pg");
  runDocker([
    "run",
    "-d",
    "--name",
    name,
    "-e",
    "POSTGRES_USER=app",
    "-e",
    "POSTGRES_PASSWORD=app",
    "-e",
    "POSTGRES_DB=chat",
    "-p",
    "127.0.0.1:0:5432",
    "postgres:16.6-alpine",
  ]);
  containers.push(name);
  const port = publishedPort(name, 5432);
  await waitUntil(`postgres ${name}`, () => {
    try {
      execFileSync("docker", ["exec", name, "pg_isready", "-U", "app", "-d", "chat"], {
        stdio: "ignore",
      });
      return true;
    } catch {
      return false;
    }
  });
  return { name, port };
}

async function startRedis(containers: string[]): Promise<NamedPort> {
  const name = uniqueContainerName("redis");
  runDocker(["run", "-d", "--name", name, "-p", "127.0.0.1:0:6379", "redis:7-alpine"]);
  containers.push(name);
  const port = publishedPort(name, 6379);
  await waitUntil(`redis ${name}`, () => {
    const out = execFileSync("docker", ["exec", name, "redis-cli", "ping"], {
      encoding: "utf8",
    });
    return out.trim() === "PONG";
  });
  return { name, port };
}

function runDocker(args: string[]): void {
  execFileSync("docker", args, { stdio: "inherit" });
}

function uniqueContainerName(kind: string): string {
  return `chat-client-e2e-${kind}-${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}
