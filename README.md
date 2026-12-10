# chat-client

브라우저에서 이메일로 가입하고, 내 탭이 이벤트 전달 서버(EDS)에 연결됐는지 확인하는 React 앱이다. 현재 직접 테스트할 수 있는 흐름은 **가입 → 자동 로그인 → WebSocket 연결 → 끊긴 연결 수동 재시도**다. 대화방 생성과 메시지 전송은 후속 기능이다.

## 로컬에서 세 서비스를 함께 실행하기

준비물은 Docker(OrbStack 또는 Docker Desktop), Go 1.27.4, Node.js 26과 npm이다. 아래는 이 컴퓨터처럼 저장소를 `~/workspace` 아래에 둔 예다. `server/`, `examples/ws-sessions/`, `apps/web/`가 각각 보이는 체크아웃을 사용한다.

| 서비스        | 로컬 주소                | 하는 일                                                                  |
| ------------- | ------------------------ | ------------------------------------------------------------------------ |
| `chat-server` | `http://127.0.0.1:8080`  | 가입, 세션 쿠키 발급, `GET /me`                                          |
| EDS           | `ws://127.0.0.1:8081/ws` | 채팅 서버와 쿠키를 확인하고 탭의 연결을 Redis에 등록                     |
| `chat-client` | `http://127.0.0.1:5173`  | 가입 화면과 연결 상태 표시. 개발 프록시가 `/signup`, `/me`, `/ws`를 전달 |

### 1. 채팅 API와 PostgreSQL 시작

```sh
cd ~/workspace/chat-server
docker compose -p chat-local -f server/compose.yaml up --build -d --wait
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/me
```

가입 전이므로 `401`이면 정상이다. PostgreSQL은 Compose 안에서 실행된다.

### 2. Redis와 EDS 시작

EDS 저장소의 WebSocket 서버 디렉터리에서 실행한다.

```sh
cd ~/workspace/event-delivery-system/examples/ws-sessions
docker run --rm -d --name chat-local-redis -p 127.0.0.1:6379:6379 redis:8.8.4-alpine
ADDR=127.0.0.1:8081 CHAT_BASE_URL=http://127.0.0.1:8080 \
  REDIS_ADDR=127.0.0.1:6379 COOKIE_NAME=session EDS_INSTANCE_ID=eds-local \
  go run ./cmd/server
```

이미 `chat-local-redis`를 실행했다면 `docker exec chat-local-redis redis-cli PING`에서 `PONG`을 확인하고 EDS만 시작한다. EDS 터미널은 열어 둔다.

### 3. 웹 앱 시작

새 터미널에서 **이 README와 `apps/web/`가 있는 클라이언트 루트**로 이동한 뒤 실행한다. 로컬 패키지의 Vite+를 사용한다.

```sh
npm ci
npx --no-install vp -C apps/web dev --host 127.0.0.1 --port 5173 --strictPort
```

브라우저에서 [로컬 채팅 클라이언트](http://127.0.0.1:5173/)를 연다. 로컬 테스트 내내 같은 호스트를 사용해야 브라우저가 같은 쿠키를 보낸다.

1. 새 이메일, 비밀번호, 닉네임을 입력하고 **Sign up**을 누른다. 상단에 사용자 ID와 **Connected**가 보이면 세 서비스가 함께 동작한다. `No messages yet`는 연결된 빈 화면이다.
2. 같은 브라우저에서 두 번째 탭을 연다. 같은 사용자로 접속하며, 각 탭에 별도 연결이 생긴다. 한 탭을 닫아도 다른 탭은 연결을 유지한다.
3. EDS 터미널에서 `Ctrl+C`를 누른다. 화면에서 연결 종료를 확인한 뒤 2단계의 Go 명령을 다시 실행하고 **Reconnect**를 누른다. `Connected`로 돌아오면 수동 재연결도 확인한 것이다.

화면이 `404`면 개발 서버가 `apps/web`에서 실행됐는지 확인한다. 세션 오류 화면이면 1단계의 `/me` 응답을, `Connection failed`이면 EDS 주소와 `docker exec chat-local-redis redis-cli PING`을 확인한다. `409`는 이미 가입한 이메일이다. 백엔드 포트를 바꾸면 개발 서버를 시작할 때 `CHAT_SERVER_URL`과 `EDS_URL`도 맞춘다.

종료할 때는 웹과 EDS 터미널에서 각각 `Ctrl+C`를 누른다. `docker stop chat-local-redis`로 로컬 Redis를 종료하고, `chat-server` 루트에서 `docker compose -p chat-local -f server/compose.yaml stop`으로 API와 PostgreSQL을 멈춘다.

## 자동 테스트

클라이언트 루트에서 실행한다. `npm run build`에는 TypeScript 타입 검사가 포함된다.

```sh
npm run check
npm test
npm run build
```

실제 브라우저 테스트는 자체 PostgreSQL·Redis 컨테이너와 두 Go 서버, Vite를 시작한다. 실행마다 임시 포트와 디렉터리를 할당하므로 로컬 앱을 켜 둬도 된다. 테스트가 끝나면 자신이 시작한 서비스와 임시 파일을 정리한다. `CHAT_SERVER_DIR`는 저장소 루트, `EDS_DIR`는 `go.mod`가 있는 WebSocket 모듈이다. 경로는 사용하는 체크아웃에 맞춘다.

```sh
npx --no-install playwright install chromium
CHAT_SERVER_DIR="$HOME/workspace/chat-server" \
  EDS_DIR="$HOME/workspace/event-delivery-system/examples/ws-sessions" \
  npm run e2e
```

브라우저 테스트에서는 재시도 버튼을 빠르게 여러 번 눌러도 소켓이 하나만 열리는지, 세션 쿠키가 사라진 뒤 재시도하면 가입 화면으로 돌아가는지도 확인한다.

Fast Refresh는 깨끗한 체크아웃에서 위의 `CHAT_SERVER_DIR`와 `EDS_DIR`를 환경 변수로 설정하고 `node e2e/fast-refresh-probe.ts button` 또는 `node e2e/fast-refresh-probe.ts message-scroller`로 확인한다. 선택한 컴포넌트를 임시로 수정해 브라우저 반영과 상태 유지를 확인한 뒤 파일을 복원한다.

## 코드 둘러보기

- `apps/web/src/routes/`와 `components/`에 가입 폼, 세션 오류, 채팅 화면이 있다. TanStack Router와 Query가 진입 시 세션을 확인한다.
- `apps/web/src/lib/socket.ts`와 `hooks/use-chat-connection.ts`가 탭별 WebSocket과 재연결 상태를 관리한다.
- `apps/web/vite.config.ts`에서 HTTP·WebSocket 개발 프록시를, `e2e/`에서 실제 서비스에 연결하는 Playwright 시나리오를 확인할 수 있다.
- 프로젝트에 설치한 개발 스킬 여덟 개의 출처와 버전은 [스킬 목록](docs/LOU-10-skill-evidence.md)에 있다.
