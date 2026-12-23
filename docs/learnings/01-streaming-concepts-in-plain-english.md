# 01: Streaming concepts in plain English

The whole picture with no jargon left unexplained. We use one running example
throughout: **you're calling your friend Riya**.

For the full form of every abbreviation, see the [Glossary](glossary.md).

---

## 1. The basic problem

Your camera produces a huge amount of data, about 300 megabits every second. Your
internet upload can handle maybe 10–20 megabits. So before anything can travel, the
video has to be shrunk.

### Codec: the "zip tool" for video
A **codec** (coder–decoder) squeezes video so it's small enough to send, and unsqueezes
it on the other side.

Its main trick is that **most of the picture doesn't change between frames**. Your wall,
your shirt and the background stay the same; only your mouth moves. So the codec sends:
- **A keyframe** (I-frame) once in a while: a full photo of the scene. It's big.
- **Delta frames** (P-frames) the rest of the time: just "the mouth moved a little". They're tiny.

If Riya misses a keyframe, her screen freezes or turns into green blocks until the next
full photo arrives. Remember this; it matters later.

Common names you'll see: **VP8** and **H.264** (video), **Opus** (audio).

### Bitrate
**Bitrate** is how much data per second the video uses.
- 720p video is about 1.5 Mbps.
- Audio is about 0.05 Mbps (tiny).

Higher bitrate means better quality, but it needs more internet.

---

## 2. Sending it: packets and UDP

The shrunk video is chopped into small **packets** (little envelopes) and sent over the
internet. There are two ways to send them:

| | Like… | Good for |
|---|---|---|
| **TCP** | Registered post: every letter must arrive, in order. If one is lost, everything waits until it's resent. | Websites, files, chat messages |
| **UDP** | Throwing paper planes: fast, but some may get lost. | **Live video** |

Why UDP for video? A frame that arrives half a second late is useless; the moment has
already passed. It's better to **skip it and keep going** than to freeze waiting for it.

The envelopes video uses are called **RTP** packets. Each one is numbered, so Riya's side
knows "I got 1, 2, 4… packet 3 is missing."

A side channel called **RTCP** carries feedback in the other direction, like "I'm losing
packets, slow down" or "I'm confused, send me a full photo (keyframe)."

---

## 3. WebRTC: the toolkit inside every browser

**WebRTC** is a feature built into Chrome, Safari, Firefox and others. It does all of
the above for you:
- turns on the camera
- compresses the video
- encrypts it
- sends it over UDP
- adjusts quality when the internet gets slow

There are two main browser functions:
- `getUserMedia()`: "give me the camera and mic"
- `RTCPeerConnection`: "a connection to one other person that carries video"

**But WebRTC leaves one thing out: it doesn't know how to find Riya.** That's our job.

---

## 4. Signaling: the matchmaker

Before you and Riya can connect directly, you have to swap some information first. It's
like swapping phone numbers before you can call.

**Signaling** is that swap, and **our Go server does it**, over a WebSocket (a connection
that stays open so messages flow instantly both ways).

What gets swapped:

**① SDP: "here's what I can do"**
A text description like: "I can send video in VP8 or H.264, audio in Opus, and here's my
encryption key."
- You send an **offer**.
- Riya replies with an **answer** ("OK, let's use VP8 and Opus").
- This pair is called the **offer/answer** exchange.

**② ICE candidates: "here are the addresses where you might reach me"**
That's the next problem.

> The key idea: **the server only passes these little notes along. The video itself does
> NOT go through our server** (in the first phases). It's like a friend introducing two
> people at a party and then walking away.

---

## 5. The hardest part: finding each other on the internet

### NAT: why your laptop has no public address
Your home Wi-Fi router gives your laptop a private address like `192.168.1.5`. The
outside world only sees your **router's** public address, and many devices share it.
This setup is called **NAT**.

So if Riya tries to send video to `192.168.1.5`, it goes nowhere.

### STUN: "what does my address look like from outside?"
A **STUN server** is like asking a stranger outside your building, "what address do you
see me coming from?" It replies with your public address and port.

Now you can tell Riya, "reach me at *this* public address." Most of the time this is
enough to connect directly. STUN is cheap; Google runs free ones.

### ICE: trying every route
**ICE** is the process of collecting every possible address:
- your local one
- the public one from STUN
- a relay one (see TURN below)

Each address is an **ICE candidate**. Both sides send their candidates through
signaling, try them in pairs, and **use the first one that works**.

### TURN: the backup when direct fails
Some networks (strict office Wi-Fi, some mobile carriers) block direct connections
completely. Then a **TURN server** acts as a **middleman post office**: you send video
to it, and it forwards the video to Riya.
- It always works.
- But it costs bandwidth, because all the video passes through it.

About 10–20% of real calls need TURN. We build our own in Phase 5.

---

## 6. Group calls: three ways to connect many people

Now imagine 5 people in a meeting.

### Option A: Mesh. "Everyone calls everyone."
```
   You ─── Riya
    │ \   / │
    │  \ /  │
    │   X   │
    │  / \  │
   Amit ─── Neha
```
Each person sends their video **separately to every other person**.
- ✅ Simple. No video server needed; our server just does matchmaking.
- ❌ With 5 people, you upload your video **4 times**. With 10 people, 9 times. Your
  internet and laptop run out fast.
- 👉 Good for 2–4 people. **This is Phases 1–3**, and it's the best way to learn the basics.

### Option B: SFU (Selective Forwarding Unit). "A post office in the middle."
```
   You ──►┐         ┌──► Riya
   Riya ─►│   SFU   │──► Amit
   Amit ─►│ (server)│──► Neha
   Neha ─►┘         └──► You
```
Everyone sends their video **once**, to the server. The server **copies and forwards**
it to everyone else.
- The server doesn't open or edit the video; it just forwards the envelopes. That's why
  it's cheap on CPU.
- ✅ You upload once, no matter how many people are in the room.
- ❌ The server needs a lot of bandwidth, and if it restarts, every call drops.
- 👉 This is what Zoom, Google Meet and Discord use. **We build it in Phase 4** with
  Pion (a Go library that speaks WebRTC).
- Remember keyframes? When someone joins mid-call, the SFU must ask the sender, "send a
  full photo now, someone new just arrived." That request is called a **PLI**.

### Option C: MCU (Multipoint Control Unit). "A TV studio in the middle."
The server **opens** everyone's video, **arranges it into one grid picture**, and sends
that single video to everyone.
- ✅ Each person receives just 1 stream, which is easy for weak devices.
- ❌ Very heavy on the server, because it does all that editing in real time. It also adds delay.
- 👉 Used by old video-conference hardware and for recordings. **We won't build one**,
  but it's good to know the name.

### Quick comparison
| | Mesh | SFU | MCU |
|---|---|---|---|
| Your upload | Many copies | 1 copy | 1 copy |
| Server work | Almost none | Forwarding only | Heavy editing |
| Good for | 2–4 people | 5–100+ people | Special cases |
| Our phases | 1–3 | 4+ | — |

---

## 7. A few more words you'll hear later

- **Track:** one stream of video *or* audio. A person sharing their camera and their
  screen has 3 tracks: camera, mic and screen.
- **Simulcast:** you upload your video in **3 sizes at once** (small, medium, large). The
  SFU sends the large one to people on good internet and the small one to people on slow
  internet. This comes in Phase 8.
- **Latency:** the delay between you moving and Riya seeing it. Under 150 ms feels live.
- **Jitter:** packets arriving unevenly. The receiver holds a few in a small waiting area
  (the **jitter buffer**) to smooth this out.
- **Packet loss:** envelopes that never arrive. A few percent is fine; WebRTC hides it.
- **DataChannel:** WebRTC can also send plain text or data, not just video. We'll use it
  for in-call chat.

---

## 8. How it all fits into our project

| Phase | What happens | Words you'll see |
|---|---|---|
| **1** | Your camera shows on screen, then 2 browser tabs call each other. Our Go server is the matchmaker. | getUserMedia, signaling, SDP, offer/answer, ICE, STUN |
| **2** | Rooms with IDs, and login tokens so only invited people can join. | REST API, JWT |
| **3** | 3–4 people in a room, each connected to everyone (mesh). Mute and camera buttons. You'll *feel* the laptop slow down with more people. | Mesh, tracks |
| **4** | Our Go server becomes the post office in the middle (SFU). 10+ people. | SFU, RTP, RTCP, PLI, keyframe |
| **5** | Our own TURN server, so calls work on strict networks. | NAT, TURN |
| **6** | Screen share, chat, "who's talking" highlight. | DataChannel, audio levels |
| **7** | Other websites can embed our meetings. | SDK, API keys |
| **8** | Smart quality per person, recording, scaling. | Simulcast, bandwidth estimation |

**One sentence to remember:** *Our Go server is first a **matchmaker** (signaling), then
becomes a **post office** (SFU) and a **backup post office** (TURN), while the browser's
built-in WebRTC does the actual video work.*
