# chat-client (LOU-10)

A web chat client for the chat-server + EDS WebSocket stack. React 19 + TypeScript on
[Vite+](https://viteplus.dev) (`vp` CLI), [TanStack Router](https://tanstack.com/router) with
[TanStack Query](https://tanstack.com/query), Tailwind CSS v4, and shadcn/ui (preset `nova`).
The realtime layer is a native browser WebSocket — no third-party socket libraries.

## How it works

- **Auth**: `GET /me` is checked on entry. The session is an HttpOnly cookie set by
  `POST /signup` (email / password / nickname) on the chat server. A `401` redirects to the
  signup page; an unreachable chat server shows a session error screen with a manual retry.
  Signup failures distinguish a `400` (invalid request) from a `409` (email already
  registered).
- **Realtime**: after `/me` succeeds, one WebSocket per authenticated tab connects to EDS
  (`GET /ws` with the session cookie). EDS authenticates the upgrade against the chat server
  and registers the connection in Redis. States are `connecting`, `connected`, `error`, and
  `disconnected`; `connected` is only reported after the socket actually opens.
- **No automatic reconnect**: nothing reconnects on TanStack Query invalidation, window
  refocus, or navigation. Recovery happens only through the manual "Reconnect" action, which
  re-checks `/me` first and only then opens a new socket. Clicks are deduplicated and obsolete
  socket events are ignored.
- **Delivery**: EDS is receive-only in this milestone; the feed renders inbound event frames
  (message frames as messages, everything else as markers). Sending a message will use the
  chat server's HTTP API, not the WebSocket.

## Dev proxy

The Vite dev server (`vp dev`) proxies to the real backends — the browser only ever talks to
one origin, so the HttpOnly cookie works for everything:

| Path      | Method | Target                          |
| --------- | ------ | ------------------------------- |
| `/signup` | POST   | chat server (default `:8080`)   |
| `/me`     | GET    | chat server (default `:8080`)   |
| `/ws`     | upgrade| EDS (default `ws://127.0.0.1:8081`) |

`GET /signup` is the SPA route and bypasses the proxy. Targets can be overridden with
`CHAT_SERVER_URL` and `EDS_URL`.

## Running it

Prereqs: Node 26+, `go` (for EDS), Docker (for Redis/Postgres in e2e).

```sh
vp install                 # install dependencies

# 1. chat server (real integration target)
cd /Users/lucashan/workspace/chat-server/server
ADDR=127.0.0.1:8080 DATABASE_URL="postgres://app:app@127.0.0.1:5432/chat?sslmode=disable" \
  MIGRATIONS="$PWD/migrations" go run ./cmd/server

# 2. EDS websocket sessions (real integration target)
cd /Users/lucashan/orca/workspaces/event-delivery-system/lou-8-websocket-sessions/examples/ws-sessions
ADDR=127.0.0.1:8081 REDIS_ADDR=127.0.0.1:6379 CHAT_BASE_URL=http://127.0.0.1:8080 \
  COOKIE_NAME=session EDS_INSTANCE_ID=eds-1 go run ./cmd/server

# 3. this client
vp dev --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173/`, sign up, and watch the connection badge. `--host 127.0.0.1`
matters: a bare `localhost` may bind IPv6-only.

## Scripts

| Command           | What it does                                  |
| ----------------- | --------------------------------------------- |
| `vp dev`          | Dev server with proxy + TanStack Router plugin |
| `npm run build`   | `tsc -b` typecheck, then `vp build`            |
| `vp test`         | Unit tests (Vitest): API mapping, socket state machine |
| `vp check`        | Format (Oxfmt) + lint (Oxlint, type-aware) + typecheck |
| `npx playwright test` | E2E against the real chat server + EDS + Redis |

## E2E

`playwright.config.ts` starts the dev server, and `e2e/global-setup.ts` provisions the real
stack: a Postgres database, an EDS Redis (Docker Compose from the integration targets), the
chat server binary, and the EDS `examples/ws-sessions` binary. Locations can be overridden
with `CHAT_SERVER_BIN`, `CHAT_SERVER_DIR`, `EDS_DIR`, and the database via `e2e/infra.ts`.

The suite (`e2e/chat.spec.ts`) covers:

- unauthenticated entry redirects to signup; signup signs in via the HttpOnly cookie and the
  socket connects (verified by `SMEMBERS eds:user:<id>` in Redis, and by the cookie being
  invisible to `document.cookie`);
- refresh re-checks `/me` and reconnects without re-signing up;
- duplicate email shows the `409` message, invalid email fails client-side without a server
  round trip, and a server-rejected signup shows the distinct `400` message;
- an unreachable chat server shows the session error screen with manual retry (retrying while
  down stays down; retrying after recovery lands in the connected chat);
- two tabs hold independent sockets in Redis; closing one tab removes only its connection id;
- EDS outage: the socket fails, and after the server recovers it stays failed until the user
  clicks "Reconnect" (no automatic reconnect);
- rapid "Reconnect" clicks deduplicate to exactly one socket.

## Skills

This work was built with eight upstream skills, installed under `.opencode/skills/` and
verified byte-identical to upstream. Path, source, version, and read evidence are recorded
in [docs/LOU-10-skill-evidence.md](docs/LOU-10-skill-evidence.md):

1. karpathy-guidelines — multica-ai/andrej-karpathy-skills
2. vercel-react-best-practices — vercel-labs/agent-skills
3. web-design-guidelines — vercel-labs/agent-skills
4. react-router — TanStack/router
5. router-query — TanStack/router
6. auth-and-guards — TanStack/router
7. shadcn — shadcn-ui/ui
8. playwright-cli — microsoft/playwright-cli
