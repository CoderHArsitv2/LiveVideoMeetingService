# Glossary

A running list of terms, added as each phase introduces them. Terms are grouped by
topic and alphabetical within each group.

## Media basics
- **Bitrate**: bits per second of encoded media. More bitrate means better quality but needs more bandwidth.
- **Codec**: an algorithm that compresses and decompresses media. VP8, H.264 and AV1 are video codecs; Opus is the usual audio codec.
- **Delta frame (P-frame)**: an encoded frame that stores only the changes from the previous frame.
- **fps**: frames per second.
- **Jitter**: variation in how long packets take to arrive.
- **Jitter buffer**: the receiver-side buffer that smooths out jitter and reorders packets.
- **Keyframe (I-frame)**: a complete, self-contained encoded picture. Decoding can start from one.
- **Latency**: the delay from capture on one side to display on the other.
- **Packet loss**: the share of packets that never arrive.

## Transport
- **NACK**: a negative acknowledgement, meaning "I'm missing packet #n, please resend it".
- **PLI (Picture Loss Indication)**: an RTCP message meaning "I can't decode, send me a keyframe".
- **RTCP**: the control and feedback channel that runs alongside RTP.
- **RTP**: Real-time Transport Protocol. Media packets carrying a sequence number and a timestamp.
- **SRTP**: Secure RTP, i.e. encrypted RTP. WebRTC always uses it.
- **TCP**: a reliable, ordered transport. Good for data, bad for live media.
- **UDP**: a fire-and-forget transport. Preferred for live media.

## Streaming protocols
- **HLS / DASH**: HTTP segment-based streaming. Scales hugely but has 6–30 s of latency.
- **RTMP**: an older ingest protocol (OBS → server) with about 2–5 s of latency.
- **WebRTC**: a browser standard for real-time, two-way, sub-second media and data.

## Topologies
- **MCU**: Multipoint Control Unit. A server that decodes everyone's video, mixes it into one stream and re-encodes it. CPU-heavy.
- **Mesh**: every participant connects directly to every other participant.
- **SFU**: Selective Forwarding Unit. A server that receives each stream once and forwards it to others without decoding.

## Backend (Phase 0)
- **CORS**: the browser rule that blocks cross-origin requests unless the server allows them.
- **Graceful shutdown**: finishing in-flight work before the process exits.
- **Middleware**: code that wraps every HTTP request (logging, auth, CORS…).
- **Structured logging**: logs made of key/value fields (`room=abc`) instead of plain text.
