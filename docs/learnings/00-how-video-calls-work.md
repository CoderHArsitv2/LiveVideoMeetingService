# 00: How video calls work (and Phase 0 backend basics)

## Part 1: What actually happens in a video call

A video call is a pipeline that runs about 30 times per second, in both directions:

```
 SENDER                                                     RECEIVER
 camera/mic → capture → encode → packetize → network → depacketize → decode → render
             (raw)     (codec)   (RTP)       (UDP)                    (codec)  <video>
```

### 1. Capture
The camera produces **raw frames**. A single 1280×720 frame is about 1.4 MB, so at
30 frames per second (fps) that's about **330 Mbps**. The mic produces raw audio
samples (for example 48,000 per second).

That's far too much data to send, which is why the next step exists.

### 2. Encode (codecs)
A **codec** (coder/decoder) compresses media. Video codecs exploit the fact that
consecutive frames are mostly the same:

- A **keyframe** (I-frame) is a complete picture. It's big, and a decoder can start from it.
- A **delta frame** (P-frame) stores only what changed since the previous frame. It's small.

So 330 Mbps of raw video becomes about **1–2.5 Mbps**. Common WebRTC codecs:

| Type | Codecs |
|---|---|
| Video | **VP8**, VP9, **H.264**, AV1 |
| Audio | **Opus** (almost always) |

> **Why keyframes matter for us later:** if a packet is lost, or someone joins mid-call,
> the decoder can't use delta frames until it gets a fresh keyframe. In Phase 4 our SFU
> will have to *ask* senders for one. That request is called a **PLI** (Picture Loss Indication).

### 3. Packetize (RTP)
Encoded frames are split into small packets, about 1,200 bytes each, using **RTP**
(Real-time Transport Protocol). Each packet carries:
- a **sequence number**, so the receiver can spot lost or reordered packets
- a **timestamp**, so audio and video can be played in sync

A companion protocol, **RTCP**, carries feedback such as "I lost packets 51–53",
"please send a keyframe" or "here's my receive quality".

In WebRTC these are always encrypted, which makes them **SRTP** and **SRTCP**.

### 4. Network: why UDP and not TCP?
TCP guarantees delivery by re-sending lost packets and holding everything after the gap
until the lost one arrives. That's great for files and terrible for live video: a frame
that arrives 500 ms late is useless. It's better to skip it and move on.

**UDP** just sends packets: no guarantees and no waiting. WebRTC builds its own smarter
recovery on top (NACK retransmits, FEC, keyframe requests) and sends media over UDP.

### 5. Receive side
Packets land in a **jitter buffer**. It holds packets for a few tens of milliseconds to
smooth out uneven arrival times ("jitter") and reorder them. Then the frames are decoded
and drawn into a `<video>` element.

### The numbers that matter

| Term | Meaning | Good value for calls |
|---|---|---|
| **Latency** | Time from the sender's camera to the receiver's screen | < 150 ms feels live; > 400 ms feels broken |
| **Bitrate** | Bits per second sent | 720p ≈ 1–2.5 Mbps, audio ≈ 32–64 kbps |
| **Packet loss** | % of packets that never arrive | < 2% is fine; > 5% is visibly bad |
| **Jitter** | Variation in packet arrival time | < 30 ms |
| **Resolution / fps** | Picture size and smoothness | 640×360 to 1280×720 at 15–30 fps |

## Part 2: Where WebRTC fits among streaming technologies

| Tech | Latency | Typical use | Direction |
|---|---|---|---|
| **HLS / DASH** | 6–30 s | YouTube, Netflix, live sports | One to many, via CDN, over HTTP |
| **RTMP** | 2–5 s | OBS → Twitch ingest | One way, into a server |
| **WebRTC** | **< 0.5 s** | Calls, meetings, cloud gaming | **Two-way**, built into every browser |

HLS is cheap and scales to millions because it's just HTTP files, but it's slow.
WebRTC is the only option fast enough for a *conversation*. That's why we use it.

### What WebRTC gives you, in one sentence
A browser API (`getUserMedia` + `RTCPeerConnection`) that captures media, picks codecs,
punches through NATs, encrypts everything and sends it peer to peer over UDP, with
congestion control built in.

### What WebRTC does *not* give you (our job)
1. **Signaling.** WebRTC doesn't say how two browsers find each other or exchange
   connection details. We build that with WebSockets in Phase 1.
2. **Rooms, auth, users.** That's our REST API (Phase 2).
3. **Scaling past a handful of people.** That's our SFU (Phase 4).
4. **A relay for blocked networks.** That's our TURN server (Phase 5).

## Part 3: Phase 0 backend concepts (Go)

### Layered structure
```
routes → middlewares → controllers → services → models/pkg
```
- **Controller:** HTTP only. Read input, call a service, write output.
  See `backend/controllers/health_controller.go`.
- **Service:** the rules and logic, with no knowledge of HTTP.
  See `backend/services/health_service.go`.
- **Model:** the shape of a DB table. GORM turns structs into tables.
  See `backend/models/models.go`.

**Why bother?** When the WebSocket signaling code needs "is this room full?", it calls the
same service the REST API uses. No duplicated logic.

### Middleware
A function that wraps every request, so it can run code before and after
`c.Next()` (the actual handler).
- Our `RequestLogger` times each request and logs it through logrus.
- `CORS` lets the Next.js app (port 3000) call the API (port 8080). Browsers block
  cross-origin calls unless the server explicitly allows them.

See `backend/middlewares/`.

### Logrus as `logger`
```go
import logger "github.com/sirupsen/logrus"

logger.WithFields(logger.Fields{"room": id, "peer": pid}).Info("peer joined")
```
**Structured fields** (key/value pairs) instead of string formatting mean you can later
filter logs by `room=abc`. That will be very handy when debugging a call with 5 peers.
Production uses JSON output; development uses coloured text (`pkg/logging`).

### GORM connection pool
`sql.DB` isn't a single connection; it's a **pool**. We cap it at 25 open connections
and reuse idle ones (`pkg/database/database.go`). `AutoMigrate` creates missing tables
and columns but never drops anything.

### Graceful shutdown
On Ctrl+C, `main.go` calls `srv.Shutdown(ctx)`: it stops accepting new connections
and lets in-flight requests finish within 10 s.

This matters more later. With live calls we'll want to tell connected peers "server
restarting" instead of just cutting them off.

### The health endpoint
`GET /health` returns `200` when everything is fine and `503` when the DB is down.
Load balancers and Docker use endpoints like this to decide whether to send traffic
to a server.

## Try it
1. `docker compose up -d`, then `cd backend && go run ./cmd/server`.
2. `curl -i localhost:8080/health` returns 200.
3. `docker compose stop postgres`, then curl again: you get **503** with `"database":"down"`.
4. `docker compose start postgres`, then curl again: back to 200. The pool reconnects on its own.
5. Watch the server terminal: every request is logged with method, path, status and latency.

## Next up: Phase 1
Get your camera on screen with `getUserMedia`, then connect two browser tabs directly
using `RTCPeerConnection`. You'll meet **SDP**, **offer/answer**, **ICE candidates**
and **STUN** for real.
