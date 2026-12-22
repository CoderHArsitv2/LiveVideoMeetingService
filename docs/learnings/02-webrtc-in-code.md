# 02: WebRTC in code (Phase 1)

[Doc 01](01-streaming-concepts-in-plain-english.md) explained the ideas. This doc shows
the actual browser APIs and where each one lives in our code.

All the WebRTC code is in [`frontend/src/lib/webrtc/`](../../frontend/src/lib/webrtc/).
It's plain TypeScript with no React, so the same code can become our embeddable SDK in
Phase 7.

---

## The 5 browser objects you need to know

| Object | What it is | Where we use it |
|---|---|---|
| `navigator.mediaDevices.getUserMedia()` | Asks for camera and mic. Returns a `MediaStream` | `hooks/useLocalMedia.ts` |
| `MediaStream` | A bundle of tracks, e.g. 1 audio + 1 video | passed around everywhere |
| `MediaStreamTrack` | One audio **or** video source. Has `.enabled` and `.stop()` | mute and camera buttons |
| `RTCPeerConnection` | **One connection to one other person.** Does ICE, encryption, codecs and sending | `lib/webrtc/call.ts` |
| `<video>.srcObject` | How you show a stream on screen | `components/VideoTile.tsx` |

---

## Step 1: Get the camera (`getUserMedia`)

```ts
const stream = await navigator.mediaDevices.getUserMedia({
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
});
```

Things to know:
- **It only works in a "secure context":** `https://` or `http://localhost`. Over plain
  `http://192.168.x.x`, `navigator.mediaDevices` doesn't even exist. That's why staging
  must be HTTPS.
- **`ideal` means "try for this".** The browser picks the closest thing the camera supports.
- **The audio options matter a lot.** Echo cancellation stops the other person hearing
  themselves through your speakers.
- **Errors have names** (`NotAllowedError`, `NotFoundError`, `NotReadableError`). We turn
  each into a human message in `explainMediaError()`.

### Showing it
```tsx
videoRef.current.srcObject = stream;          // not `src=`! Streams aren't URLs
<video autoPlay playsInline muted />           // muted for YOUR OWN video, or you hear yourself
```
- `playsInline` stops iPhones from going fullscreen.
- We mirror your own tile with CSS (`-scale-x-100`) because that's what people expect from a selfie view.

### Mute vs. camera off: `enabled` vs `stop()`
| | `track.enabled = false` | `track.stop()` |
|---|---|---|
| What the other side gets | silence / black frames | the track ends for good |
| Can you turn it back on? | yes, instantly | no, you must call getUserMedia again |
| Camera light | stays on | turns off |

Our mic and camera buttons use `enabled`. We call `stop()` only when you leave the page.

---

## Step 2: One `RTCPeerConnection` per person

```ts
const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });

// What we SEND: each track becomes an "m=" (media) section in the SDP
for (const track of stream.getTracks()) pc.addTrack(track, stream);

// What we RECEIVE
pc.ontrack = (ev) => { remoteVideo.srcObject = ev.streams[0]; };

// Addresses we discover → send each to the other side through signaling
pc.onicecandidate = ({ candidate }) => {
  if (candidate) signaling.send({ type: "ice-candidate", to: peerId, payload: candidate.toJSON() });
};
```

We keep these connections in a `Map<peerId, PeerEntry>`. Phase 1 allows 2 people, but
the same code handles 3–4 people in Phase 3 (mesh = one connection per other person).

---

## Step 3: The offer/answer dance

The **newcomer** (Bob) calls the person already in the room (Alice):

```
Bob                                             Alice
───                                             ─────
offer = await pc.createOffer()
await pc.setLocalDescription(offer)
     ─────── offer (via server) ──────────────►
                                                await pc.setRemoteDescription(offer)
                                                answer = await pc.createAnswer()
                                                await pc.setLocalDescription(answer)
     ◄────── answer (via server) ─────────────
await pc.setRemoteDescription(answer)
     ◄═════ ice-candidate messages both ways ═══►
                 ICE connects → media flows
```

**Remember the rule:** every side calls **setLocal** for its own description and
**setRemote** for the other side's.

- **`setLocalDescription` also starts ICE gathering**, which is when `onicecandidate`
  begins firing.
- An offer is about 6 KB of text (see the SDP section below). We never parse it ourselves;
  the server just passes it along.

See `handle()` in [`call.ts`](../../frontend/src/lib/webrtc/call.ts).

---

## Step 4: ICE candidates, and the "arrived too early" problem

Candidates are sent **as they're discovered** ("trickle ICE"), so the call connects in
about 1 second instead of waiting for all of them.

**The catch:** a candidate can arrive *before* the offer or answer it belongs to has been
applied. `addIceCandidate()` throws if there's no remote description yet. Our fix:

```ts
if (pc.remoteDescription) await pc.addIceCandidate(c);
else entry.pendingCandidates.push(c);            // park it
// ...then, right after setRemoteDescription():
for (const c of pendingCandidates.splice(0)) await pc.addIceCandidate(c);
```

**We also process incoming messages one at a time**, through a promise queue. The
handlers are `async`; if two of them overlapped, a candidate could be handled in the
middle of `setRemoteDescription`.

---

## A real log from our test run

This is Alice's signaling panel when Bob joined. `→` = sent, `←` = received, `•` = local event:

```
→ join: room "e2e-mxz2qf98" as Alice
← joined: 0 peer(s) already here                ← empty room, so Alice waits
← peer-joined: Bob                              ← Bob arrived; HE will send the offer
← offer: SDP 5927 bytes, media: audio + video
• track: receiving audio from Bob               ← ontrack fires as soon as the offer is applied
• track: receiving video from Bob
← ice-candidate: host (local network) over udp  ← Bob's candidates (some arrived early)
→ answer: SDP 5629 bytes, media: audio + video
• ice: Bob: checking                            ← ICE is testing address pairs
→ ice-candidate: host (local network) over udp
• connection: Bob: connecting                   ← DTLS handshake (exchanging encryption keys)
→ ice-candidate: srflx (public, via STUN) over udp   ← Google's STUN server told us our public IP
← ice-candidate: host (local network) over tcp
• ice: finished gathering candidates for Bob
• ice: Bob: connected
• connection: Bob: connected                    ← 🎉 media is flowing
```

And the stats panel (from `getStats()`):
```
Path         direct (same network) · udp
Candidates   local host ↔ remote host
Round trip   1 ms
Video in     640×360 @ 30 fps
Video bitrate 443 kbps
Audio bitrate 32 kbps
Packets lost 0
```

Both tabs were on the same machine, so ICE chose **host ↔ host** (local addresses) with
1 ms round trip. Between two homes you'd see **srflx** (the public address from STUN),
and on strict networks **relay** (TURN, Phase 5).

### Candidate types cheat-sheet
| Type | Short for | Meaning |
|---|---|---|
| `host` | — | Your machine's own address (LAN IP) |
| `srflx` | server reflexive | Your public address, as seen by the STUN server |
| `prflx` | peer reflexive | An address discovered *during* the connectivity checks |
| `relay` | — | An address on a TURN server, which relays your traffic |

---

## A peek inside SDP

An SDP offer is plain text with one `key=value` per line. The lines worth recognizing:

```
v=0                                         version
o=- 4611731400430051336 2 IN IP4 127.0.0.1  origin (session id)
a=group:BUNDLE 0 1                          send audio + video over ONE connection
m=audio 9 UDP/TLS/RTP/SAVPF 111 63 9 0 8    an audio section; 111, 63… are codec numbers
a=rtpmap:111 opus/48000/2                   111 = Opus, 48 kHz, stereo
a=ice-ufrag:Xk3f / a=ice-pwd:...            ICE credentials for this session
a=fingerprint:sha-256 4A:...                DTLS certificate fingerprint (encryption)
a=sendrecv                                  direction: send and receive
m=video 9 UDP/TLS/RTP/SAVPF 96 97 98 ...    a video section
a=rtpmap:96 VP8/90000                       96 = VP8, 90 kHz RTP clock
a=rtcp-fb:96 nack pli                       "I support NACK and PLI feedback" (see doc 01)
```

Want to see a full one? Open `chrome://webrtc-internals` during a call.

---

## Gotchas we hit while building Phase 1

1. **Next.js 16: `useParams()` must be inside `<Suspense>`.** Reading URL data in a client
   component now needs a Suspense boundary. Fix: `page.tsx` renders
   `<Suspense><RoomClient/></Suspense>`.
2. **`useEffect(() => el.scrollIntoView())` crashed the page.** Newer Chrome makes
   `scrollIntoView()` return a Promise. A one-line arrow function *returns* that Promise,
   and React expects an effect to return either nothing or a cleanup function. Fix: add
   braces `{ … }`.
3. **The fake microphone in automated tests sent no audio.** An `AudioContext` created
   without a user click starts **suspended** (the browser's autoplay policy), so it
   produced no sound to send. A real mic from `getUserMedia` isn't affected.
4. **Signaling is not the call.** We killed the Go server in the middle of a test call:
   the video **kept playing**, because media goes browser to browser. Only joining and
   leaving stopped working. In Phase 4 (SFU) this changes completely.

---

## Try it yourself

```bash
docker compose up -d
cd backend && go run ./cmd/server
cd frontend && npm run dev
```
1. Open http://localhost:3000, click **New meeting**, type a name and click **Join**.
2. Copy the invite link into a **second tab** (or a different browser) and join.
3. Watch the **signaling log**: you'll see the same sequence as the log above.
4. Open `chrome://webrtc-internals` in a third tab and explore. Look for
   `candidate-pair`, `inbound-rtp` and the graphs.
5. Experiments:
   - Click **Camera off**. The other side sees black, but the connection stays up (`enabled = false`).
   - Open a **third tab**. It's rejected with "room is full".
   - **Stop the Go server (Ctrl+C) mid-call.** The video keeps going!
   - **Phone test:** this needs HTTPS. It will work once staging is on Render.
