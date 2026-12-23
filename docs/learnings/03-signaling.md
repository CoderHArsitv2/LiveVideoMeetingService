# 03: Signaling: our WebSocket protocol (Phase 1)

WebRTC needs a way for two browsers to swap SDP and ICE candidates *before* they can
talk directly. WebRTC deliberately doesn't say how. **We built it with a WebSocket and
a small JSON protocol.**

Code: [`backend/pkg/signaling/`](../../backend/pkg/signaling/) (Go) and
[`frontend/src/lib/webrtc/signaling.ts`](../../frontend/src/lib/webrtc/signaling.ts).

---

## Why a WebSocket?

| | HTTP request | WebSocket |
|---|---|---|
| Who can start a message | Only the client | **Both sides, any time** |
| Connection | Opened and closed per request | Stays open |
| Good for | "Give me data" | "Tell me the moment someone joins" |

The server must be able to *push* "Bob just joined" or "here's Bob's offer" to Alice
without her asking. A WebSocket gives us that.

It starts life as a normal HTTP `GET /ws` with an `Upgrade: websocket` header. Our
controller "upgrades" it, and from then on it's a two-way pipe.

---

## The message envelope

Every message, in both directions, has the same shape:

```json
{ "v": 1, "type": "offer", "roomId": "abc", "from": "<peer-id>", "to": "<peer-id>", "payload": { … } }
```

| Field | Who sets it | Why |
|---|---|---|
| `v` | sender | Protocol version. A tab left open across a deploy gets told to reload if it changes |
| `type` | sender | What kind of message (see below) |
| `roomId` | client on `join`, server on the rest | Which room |
| `from` | **always the server** | So nobody can pretend to be someone else. The server overwrites whatever the client sent |
| `to` | client, on relayed messages | Which peer should receive this |
| `payload` | sender | The content. The server forwards SDP and candidates **without reading them** |

## Message types

| Type | Direction | Payload | Meaning |
|---|---|---|---|
| `join` | client → server | `{name}` | Put me in `roomId` |
| `joined` | server → client | `{selfId, peers:[{id,name}]}` | You're in; here's who's already here |
| `peer-joined` | server → others | `{id, name}` | Someone new arrived. **They** will send you an offer |
| `offer` | relayed | SDP offer | |
| `answer` | relayed | SDP answer | |
| `ice-candidate` | relayed | ICE candidate | |
| `peer-left` | server → others | `{id}` | Close your connection to this peer |
| `leave` | client → server | — | I'm leaving (closing the socket does the same) |
| `error` | server → client | `{code, message}` | `room_full`, `peer_not_found`, `not_in_room`, `bad_message`, `unsupported_version`… |

---

## Design decisions (and why)

### 1. The newcomer always makes the offer
If Alice and Bob both sent offers at the same time, each would be waiting for an answer
while holding an offer from the other. This collision is called **glare**.

Our rule avoids it entirely: whoever joins **last** sends offers to everyone already in
the room, and existing peers only ever *answer*.

> The fancier general solution is called "perfect negotiation": one side is "polite"
> and backs off. We'll need it in Phase 3–4, once either side can add tracks mid-call
> (e.g. screen share).

### 2. The server doesn't understand SDP
The payload is stored as `json.RawMessage` in Go: raw bytes the server never parses.
This keeps the server simple, and it isn't tied to any WebRTC version. In Phase 4 the
SFU *will* read SDP, because it becomes a peer itself.

### 3. The server is the source of truth for identity
The server generates the peer ID (a UUID) when the socket connects, and stamps `from`
on every relayed message. Later (Phase 2) the user's name and permissions will come from
a signed JWT, not from what the client claims.

### 4. Rooms exist only in memory, created on first join
`map[roomID]map[peerID]*Client`. The room is created when the first person joins and
deleted when the last person leaves. Phase 2 adds real rooms in Postgres (who created
them, max size, expiry); the in-memory map stays for "who's connected right now".

**Note:** because this is in memory, **one room must live on one server**. With several
backend servers, we'd need either sticky routing by room or a shared message bus
(Redis). That's a Phase 8 topic.

---

## Go concurrency: how one server handles many sockets

Each connected browser gets a `Client` with **two goroutines**:

```
             ┌─────────────── Client ───────────────┐
socket ────► │ readPump  → hub.HandleMessage(msg)   │
             │                                      │
socket ◄──── │ writePump ← send chan []byte (64)    │ ◄── hub.enqueue(...)
             └──────────────────────────────────────┘
```

- **Why two?** The gorilla/websocket rule is one reader and one writer at a time. If
  several goroutines wrote to the same socket at once, the frames would get mixed up. So
  *only* `writePump` writes; everyone else puts messages on the `send` channel.
- **One mutex on the hub** protects the rooms map. We hold it only while touching maps
  and queueing bytes, **never during network I/O**, so a slow client can't freeze everyone.
- **Slow clients get dropped.** If a client's 64-message queue is full, we close it
  instead of blocking the room.
- **The closed-channel trap.** In Go, sending on a closed channel *panics* (crashes). We
  track `closed` under the same mutex and refuse to queue after close.
- **Ping/pong keep-alive.** Every ~54 s the server pings; if no pong arrives within 60 s,
  the connection is treated as dead. Without this, proxies like Render's silently drop
  idle sockets, and the server keeps "ghost" peers in rooms.

### Security: checking Origin
Browsers apply CORS to `fetch`, **but not to WebSockets**. Without a check, any website
you visit could open a socket to our server from your browser. The upgrader's
`CheckOrigin` only allows origins from `CORS_ALLOWED_ORIGINS`.

---

## Tests
[`hub_test.go`](../../backend/pkg/signaling/hub_test.go) starts a real HTTP server and
connects real WebSocket clients. It checks:
- the join → joined → peer-joined flow
- that offers are relayed unchanged and that a client can't fake `from`
- room full, relaying before joining, unknown peers, and wrong protocol versions
- peer-left when someone disconnects

```bash
cd backend && go test -race ./pkg/signaling/
```
`-race` turns on Go's race detector, which catches two goroutines touching the same
data unsafely. Always use it for concurrent code.
