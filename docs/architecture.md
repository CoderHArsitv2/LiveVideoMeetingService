# Architecture

> This doc grows each phase. Sections marked *(planned)* describe where we're heading.

## The big picture

```
 Browser A ──┐   WebSocket (signaling: SDP offers/answers, ICE candidates)
 Browser B ──┼──────────────►  Go server (Gin)
 Browser C ──┘                   ├── REST API (apps, rooms, tokens)   → Postgres (GORM)
      │                          ├── Signaling hub (rooms, peers)
      │  media (SRTP over UDP)   ├── SFU (Pion)            (planned, Phase 4)
      └─────────────────────────►└── TURN/STUN (pion/turn) (planned, Phase 5)
```

There are two very different kinds of traffic:

| | Control plane | Media plane |
|---|---|---|
| What | "Who's in the room", "here is my offer", auth | Actual audio/video packets |
| Volume | A few small JSON messages | Megabits per second, per person |
| Transport | HTTP + WebSocket (TCP) | SRTP over UDP (falls back to TCP/TURN) |
| Who handles it | Our Gin server | Phases 1–3: browsers talk **directly** (mesh). Phase 4+: our SFU |

Keeping these two separate in your head is the most important idea in this project.

## Topologies we'll implement

**Mesh (Phases 1–3).** Each browser opens one `RTCPeerConnection` per other participant.
The server only relays signaling messages and never sees media.
- Upload per person = (N − 1) × your video bitrate, so it falls apart past ~4 people.

**SFU (Phase 4+).** Each browser opens one connection to the server and uploads once.
The server forwards each track to every subscriber without decoding it.
- Upload per person = 1 × bitrate.
- The server's download is N × bitrate, and its upload is N × (N − 1) × bitrate.

## Backend layers

```
HTTP request
   │
   ▼
routes/        which handler handles this URL + which middleware runs
   │
middlewares/   cross-cutting: request logging, CORS, (later) auth
   │
controllers/   read params/body, validate, call a service, write JSON
   │
services/      business rules ("a room can't have more than N people")
   │
models/  +  pkg/database   persistence via GORM
```

`pkg/` holds larger self-contained subsystems:
- `database`
- `logging`
- `signaling`: in-memory rooms, plus a read/write goroutine pair per WebSocket
- later: `sfu`, `turn`

## Frontend layers

```
app/room/[roomId]   page (Suspense) → room-client.tsx (UI)
hooks/              useLocalMedia (getUserMedia, mute/camera)  ·  useCall (state from CallSession events)
lib/webrtc/         call.ts: CallSession, one RTCPeerConnection per remote peer
                    signaling.ts: WebSocket wrapper · protocol.ts: message types · stats.ts: getStats()
```
`lib/webrtc` has no React in it, so it can become the embeddable SDK in Phase 7.

`utils/` holds tiny stateless helpers.

## Startup sequence (`cmd/server/main.go`)
1. `config.Load()` reads `.env` and the environment.
2. `logging.Init()` sets the logrus level and format (JSON in production).
3. `database.Connect()` opens the pool and pings it; the server exits if the DB is down.
4. `database.Migrate()` runs AutoMigrate on all models.
5. Build services → controllers → `routes.Setup()`.
6. `ListenAndServe` runs in a goroutine; main waits for SIGINT/SIGTERM.
7. On a signal, `srv.Shutdown()` finishes in-flight requests (10s budget).

## Endpoints

| Method | Path | Phase | Description |
|---|---|---|---|
| GET | `/health` | 0 | Liveness + DB check. 200 if ok, 503 if the DB is down |
| GET | `/ws` | 1 | WebSocket signaling. Protocol: [learnings/03-signaling.md](learnings/03-signaling.md) |
| — | `/api/v1/...` | 2 | Apps, rooms, tokens *(planned)* |
