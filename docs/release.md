# Release Flow

How code goes from a branch on your laptop to real users. Some of this is built
already; the rest gets added phase by phase (see the [roadmap](#roadmap) at the end).

> Prices and plan limits below were correct to the best of our knowledge in Dec 2026.
> Check the provider's pricing page before relying on them.

---

## 1. The monorepo

One GitHub repository holds everything:

```
LiveVideoMeetingService/
├── backend/        Go: REST API, signaling, (later) SFU + TURN
├── frontend/       Next.js meeting app
├── sdk/            (Phase 7) embeddable JS SDK, published to npm
├── docs/
├── docker-compose.yml
└── .github/workflows/
```

**Why a monorepo?** A signaling change usually touches the backend and the frontend at
the same time. One repo means one PR, one review and one version for both, so they can
never drift out of sync.

**The catch:** CI shouldn't rebuild the frontend when only Go code changed. We use
**path filters**, so backend jobs run only when `backend/**` changes, and frontend jobs
only when `frontend/**` changes.

---

## 2. Branches and versions

```
feature/phase-1-signaling ──PR──► main ──(auto)──► staging
                                    │
                                    └──git tag v0.1.0──► production
```

- **`main` must always be deployable.** All work happens on short-lived branches and
  is merged through a PR once CI passes.
- **One version for the backend and the web app together**: `v0.MINOR.PATCH`.
  - Each phase bumps MINOR: Phase 1 → `v0.1.0`, Phase 2 → `v0.2.0`, …
  - Bug fixes bump PATCH: `v0.1.1`.
  - We go to `v1.0.0` when the API is stable enough for other people to embed.
- **The SDK gets its own tags** (`sdk-v1.2.0`), because customers upgrade it on their
  own schedule, separately from our server releases.

---

## 3. Automated checks (GitHub Actions)

| Trigger | Jobs |
|---|---|
| Pull request | **backend** (if `backend/**` changed): `go vet`, `go test`, `go build`.<br>**frontend** (if `frontend/**` changed): `npm ci`, `npm run lint`, `npm run build` |
| Push to `main` | Same checks. Render then auto-deploys `main` to **staging** |
| Tag `v*` | Build Docker images tagged with the version and push them to GitHub Container Registry (GHCR). Then deploy that exact image to **production** |

**Build once, deploy that same build everywhere.** Production runs the image built from
the tag, not a fresh build on the server. If you ever need to roll back, the old image
is still in the registry, unchanged.

The PR checks live in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

---

## 4. Environments

| Env | Where | Deploys when | Purpose |
|---|---|---|---|
| local | `docker compose` on your Mac | you run it | development |
| staging | **Render** | every merge to `main` | test real calls over HTTPS on real devices |
| production | **VPS** (see §6) | a `v*` tag is pushed | real users |

---

## 5. Staging on Render

### What Render is good at
- **Free HTTPS on a `*.onrender.com` domain.** HTTPS is required because browsers only
  allow camera access on `https://` or `localhost`.
- **Auto-deploy from `main`.**
- **WebSockets work**, which is what our signaling server needs.
- **Monorepo support:** each service gets a `rootDir` (`backend/`, `frontend/`) in a
  `render.yaml` "Blueprint" file.

### ⚠️ Render's limit for video: no UDP
Render web services accept **only HTTP(S) on one port**. You can't open UDP ports.

| Phase | What the server handles | Works on Render? |
|---|---|---|
| 1–3 (mesh) | Signaling only. Video goes directly between browsers | ✅ Yes |
| 4+ (SFU) | Video itself, over a range of UDP ports | ❌ No |
| 5 (TURN) | Relaying UDP on port 3478 | ❌ No |

**So the plan is:**
- **Phases 1–3:** staging runs entirely on Render.
  - Services: backend web service, frontend web service, Render Postgres.
  - For STUN (how a browser finds its public address) we use Google's free public server.
  - Without TURN, calls on some strict networks (e.g. corporate Wi-Fi) will fail. That's
    expected for now, and seeing it happen teaches you why Phase 5 exists.
- **From Phase 4:** the backend's video server moves to a small VM that's a copy of the
  production setup. The frontend can stay on Render.

### Render gotchas
- **Free web services spin down after ~15 minutes idle.** That drops every WebSocket,
  and the next visit waits ~1 minute for a cold start. Use the cheapest paid plan for
  the backend if this gets annoying.
- **Free Render Postgres expires** after a limited period. Fine for staging, never for prod.
- **Render puts its own proxy in front of the app.** Read the client IP from
  `X-Forwarded-For` (Gin's `c.ClientIP()` handles this once trusted proxies are set).

---

## 6. Production hosting: AWS or something cheaper?

### What actually costs money for video: bandwidth out of the server
CPU and RAM are cheap for an SFU, because it forwards packets without decoding them.
What's expensive is **data sent out of the server (egress)**, and video uses a lot of it.

**Example: one 4-person SFU call, at 1.5 Mbps per video stream**
- Each person receives 3 streams, so the server sends 4 × 3 × 1.5 = **18 Mbps**.
- That's about **8 GB per hour** of meeting.

| Provider | Egress pricing (approx.) | 100 meeting-hours/month (~800 GB) |
|---|---|---|
| **AWS EC2** | ~$0.09/GB after the first 100 GB | **~$60 in bandwidth alone** |
| AWS Lightsail | VM plan includes ~1–3 TB, then ~$0.09/GB | included |
| DigitalOcean Droplet | ~1–4 TB included, then $0.01/GB | included |
| **Hetzner Cloud** | **~20 TB included** (EU regions), then ~€1/TB | included |

**Note on mesh phases:** while video goes directly between browsers, our server
carries almost no traffic, so bandwidth only becomes a real cost from the SFU onwards.

### Recommendation
1. **Cheapest and great for learning: a Hetzner Cloud VM**
   - ~€4–8/month for 2–4 vCPU and 4–8 GB RAM, with 20 TB of traffic included.
   - Choose an EU region if your users are in Europe or India. Check latency to your
     users; Hetzner's US and Singapore regions include less traffic.
2. **If you want AWS on your CV: AWS Lightsail**, not EC2. It's the same idea as a VPS,
   bandwidth is bundled, and you can move to EC2 later.
3. **Use plain EC2 / ECS / autoscaling only when you really need multiple media servers.**
   At that point you'd also handle the egress cost (cheaper regions, or committed pricing).

Whichever you choose, the setup is identical, so switching later is easy:

```
VM (Ubuntu)
└── docker compose
    ├── caddy       ← HTTPS (automatic Let's Encrypt), reverse proxy for :443
    ├── backend     ← Go image from GHCR (HTTP + WebSocket + UDP 50000–50100 for SFU)
    ├── frontend    ← Next.js image from GHCR
    ├── turn        ← (Phase 5) UDP/TCP 3478
    └── postgres    ← or a managed DB later
Firewall: 22 (SSH, your IP only), 80, 443, 3478/udp+tcp, 50000–50100/udp
```

### How a production deploy happens
1. GitHub Actions builds `backend:v0.4.0` and `frontend:v0.4.0` and pushes them to GHCR.
2. GitHub Actions SSHes into the VM. The SSH key is stored as a GitHub secret.
3. It sets `TAG=v0.4.0`, then runs `docker compose pull`, runs DB migrations, and
   runs `docker compose up -d`.
4. It polls `GET /health` until it returns 200. If it doesn't, the deploy is marked
   failed and you roll back.

---

## 7. Rules specific to video calls

### 7.1 HTTPS everywhere
`getUserMedia` (camera and mic) only works in a "secure context". Staging and prod must
both be HTTPS, which is why the first real deploy comes before you can test on a phone.

### 7.2 The server must know its public IP (SFU phases)
- An SFU tells each browser "send your video to *this IP and port*".
- Inside a VM or container, the server only sees its private IP (e.g. `10.0.0.5`).
- So we configure the public IP explicitly (`PUBLIC_IP` env var). Pion calls this
  **NAT 1:1 IP mapping**.
- If this is wrong, signaling succeeds but no video ever arrives. That's the #1 bug
  when people deploy WebRTC.

### 7.3 Restarts affect live calls differently in each phase

| Phase | What a backend restart does |
|---|---|
| Mesh (1–3) | Calls in progress **keep going**: video is between the browsers. Only join and leave pause until the server is back. |
| SFU (4+) | **Every call drops**: all video goes through the server. |

So from Phase 4, releases need **connection draining**:
1. The new server starts. New joins go to it.
2. The old server stops accepting joins and tells its clients "server updating, reconnecting…".
3. The old server waits until its rooms are empty, or a time limit runs out (e.g. 30 min).
4. Then it exits. The graceful shutdown already in `main.go` is the first piece of this.

On a single VM, the simple version is to deploy at quiet hours and let clients
auto-reconnect. The client auto-reconnect itself we build in Phase 3.

### 7.4 Three separate things need versions

| What | How | Why |
|---|---|---|
| REST API | `/api/v1/...`. Breaking changes go in `/v2` | Customers' backends call it |
| Signaling protocol | Every WebSocket message has a `v` field | A tab opened before a deploy may still be in a call afterwards |
| JS SDK | npm package with its own versions (`sdk-v*` tags) | Customers pin a version |

---

## 8. Database migrations

- **Now:** GORM `AutoMigrate` runs at startup. Convenient while we're learning.
- **Before the first prod deploy (Phase 7):** switch to numbered SQL migration files
  with `golang-migrate`. The deploy runs them as a separate step before the new app starts.
- **Every migration must work with the previous app version too ("expand and contract"):**
  - Release N: add the new column and write to both the old and new columns.
  - Release N+1: switch reads to the new column.
  - Release N+2: drop the old column.

  This is what makes rollbacks safe.

---

## 9. Checklist for each release

1. The PR is merged to `main` with CI green.
2. Render auto-deploys staging. Wait for it to finish.
3. Smoke test on staging:
   - `GET /health` returns 200.
   - Make a 2–3 person call: laptop plus phone, with the phone **on mobile data, not Wi-Fi**.
   - Turn camera and mic off and on, and leave and rejoin.
4. Tag and push: `git tag v0.X.Y && git push origin v0.X.Y`.
5. GitHub Actions builds, pushes and deploys to prod, then checks `/health`.
6. Repeat the quick call test on prod.
7. **Rollback:** run `TAG=v0.X.(Y-1) docker compose up -d` on the VM, or re-run the
   deploy job for the previous tag.

---

## Roadmap

| Phase | Release work |
|---|---|
| 0 ✅ | PR checks (`ci.yml`) |
| 1 | Push to GitHub, connect Render, add `render.yaml`, first staging deploy |
| 3 | Client auto-reconnect; testing across devices on staging |
| 4 | Dockerfiles; staging media server moves to a VM; `PUBLIC_IP`; UDP port range |
| 5 | TURN on the VM; TURN secret stored as an env secret |
| 7 | Production VM, `golang-migrate`, tag-triggered deploy workflow, SDK publishing |
| 8 | Connection draining; metrics and alerts |
