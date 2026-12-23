# Live Video Meeting Service

A self-hosted, plug-and-play video conferencing service built on **WebRTC**, with no
third-party video provider. The backend is Go (Gin + GORM + Postgres); the frontend
is Next.js.

The project doubles as a **learning journey**: every phase ships working code
plus a beginner-friendly write-up in [`docs/learnings/`](docs/learnings/).

---

## Status

| Phase | What | Status |
|---|---|---|
| 0 | Foundations: Go server, Postgres, Next.js, health check | ✅ done |
| 1 | Camera access + 1:1 call over WebSocket signaling | ✅ done |
| 2 | Rooms, REST API, API keys, JWT room tokens | ⏳ next |
| 3 | Mesh group calls (3–4 people) | ⬜ |
| 4 | SFU with Pion (10+ people) | ⬜ |
| 5 | TURN server (strict networks) | ⬜ |
| 6 | Screen share, chat, active speaker, network quality | ⬜ |
| 7 | Plug and play: JS SDK, iframe embed, webhooks | ⬜ |
| 8 | Simulcast, bandwidth estimation, deploy, recording (stretch) | ⬜ |

---

## Quick start

**Prerequisites:**
- Go 1.23+ (the module asks for 1.25; Go downloads that toolchain automatically)
- Node 20+
- Docker Desktop

```bash
# 1. Start Postgres
docker compose up -d

# 2. Run the backend  →  http://localhost:8080
cd backend
cp .env.example .env        # first time only
go run ./cmd/server

# 3. Run the frontend →  http://localhost:3000
cd frontend
cp .env.example .env.local  # first time only
npm install                 # first time only
npm run dev
```

Check that everything is up:

```bash
curl localhost:8080/health
# {"success":true,"data":{"status":"ok","database":"up","uptime":"12s"}}
```

Then open http://localhost:3000 and click **New meeting**. Open the invite link in a
second tab to call yourself. The right-hand panel shows every signaling message and live
connection stats.

**Troubleshooting:** the Docker Postgres is exposed on host port **5433**, not 5432, so
it doesn't clash with a Postgres already installed on your machine. If you see
`role "meet" does not exist`, the server is talking to the wrong Postgres: check
`DB_PORT=5433` in `backend/.env`.

---

## Repository layout

```
.
├── backend/                 Go API + signaling (+ SFU later)
│   ├── cmd/server/          main.go: wiring & graceful shutdown
│   ├── config/              env-based configuration
│   ├── controllers/         Gin handlers (thin: parse → call service → respond)
│   ├── services/            business logic
│   ├── models/              GORM models (DB tables)
│   ├── routes/              URL → controller map
│   ├── middlewares/         logging, CORS, auth
│   ├── pkg/                 bigger internal building blocks
│   │   ├── database/        GORM connection + migrations
│   │   ├── logging/         logrus setup
│   │   └── signaling/       WebSocket hub: rooms, peers, message relay
│   └── utils/               small shared helpers (JSON envelope…)
├── frontend/                Next.js app (App Router, TypeScript, Tailwind)
│   └── src/
│       ├── lib/webrtc/      framework-free WebRTC client (signaling, call, stats)
│       ├── hooks/           useLocalMedia (camera), useCall (React wrapper)
│       ├── components/      VideoTile, SignalingLog, PeerStats
│       └── app/             / (home) and /room/[roomId]
├── docs/
│   ├── architecture.md      how the pieces fit together
│   └── learnings/           concept notes, one per phase
├── .github/workflows/       CI, path-filtered per app (see docs/release.md)
└── docker-compose.yml       local Postgres
```

### Backend conventions
- Logrus is always imported as `logger "github.com/sirupsen/logrus"`.
- Requests flow **routes → controllers → services → models / pkg**. Controllers never touch the DB directly.
- Every REST response uses the same envelope: `{ "success": bool, "data": ..., "error": "..." }`.
- Config comes only from env vars (see `backend/.env.example`).

---

## Docs
- [Architecture](docs/architecture.md)
- [Release flow](docs/release.md): branches, CI, Render staging, production hosting
- [Learnings index](docs/learnings/README.md)
