import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  readState,
  removeState,
  spawnServer,
  stopServer,
  waitForHttp,
  writeState,
  type E2EState,
} from "./infra";

/**
 * The browser checks run against the real integration targets, built from
 * local checkouts. Point these at your checkouts:
 *
 *   CHAT_SERVER_DIR  chat-server repo root (must contain server/go.mod)
 *   EDS_DIR          EDS checkout's examples/ws-sessions directory (go module)
 *
 * Everything else is disposable: fresh Postgres and Redis containers on
 * ephemeral host ports and server binaries built into a temp dir. The
 * servers listen on the same fixed loopback ports (8080/8081) as the app's
 * dev proxy defaults. Shared services are never flushed or mutated.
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
  removeState();

  const binDir = path.join(os.tmpdir(), "chat-client-e2e", "bin");
  fs.mkdirSync(binDir, { recursive: true });
  // Self-heal leftovers from an interrupted previous run.
  killLeftoverServers(binDir);
  removeLeftoverContainers();

  const containers: string[] = [];
  let state: E2EState | undefined;
  try {
    const pg = await startPostgres();
    containers.push(pg.name);
    const redis = await startRedis();
    containers.push(redis.name);

    // The servers use the same well-known loopback ports as the app's dev
    // proxy defaults (vite.config.ts), so no port wiring is needed for the
    // dev server. DB and Redis stay on ephemeral container ports.
    const chatServerPort = 8080;
    const edsPort = 8081;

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
    teardown(state, containers);
    throw error;
  }

  return async () => {
    teardown(state, containers);
  };
}

function teardown(state: E2EState | undefined, containers: string[]): void {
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
  removeState();
  for (const name of containers) {
    try {
      execFileSync("docker", ["rm", "-f", name], { stdio: "ignore" });
    } catch {
      // Container already gone.
    }
  }
}

function killLeftoverServers(binDir: string): void {
  for (const binary of ["chat-server", "eds-ws-sessions"]) {
    try {
      execFileSync("pkill", ["-f", path.join(binDir, binary)], {
        stdio: "ignore",
      });
    } catch {
      // pkill exits non-zero when nothing matches.
    }
  }
}

function removeLeftoverContainers(): void {
  let names: string[] = [];
  try {
    names = execFileSync("docker", ["ps", "-aq", "--filter", "name=chat-client-e2e-"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n")
      .filter(Boolean);
  } catch {
    return;
  }
  for (const id of names) {
    try {
      execFileSync("docker", ["rm", "-f", id], { stdio: "ignore" });
    } catch {
      // Already gone.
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

async function startPostgres(): Promise<NamedPort> {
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

async function startRedis(): Promise<NamedPort> {
  const name = uniqueContainerName("redis");
  runDocker(["run", "-d", "--name", name, "-p", "127.0.0.1:0:6379", "redis:7-alpine"]);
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
