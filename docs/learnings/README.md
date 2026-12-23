# Learnings

Notes written alongside the code, in the order you'll need them. Each doc explains
the *concepts* first, then points at the exact code that implements them.

| # | Doc | Phase |
|---|---|---|
| 00 | [How video calls work + Phase 0 backend basics](00-how-video-calls-work.md) | 0 |
| 01 | [Streaming concepts in plain English](01-streaming-concepts-in-plain-english.md): mesh, SFU, MCU, STUN, TURN… | before 1 |
| 02 | [WebRTC in code](02-webrtc-in-code.md): getUserMedia, RTCPeerConnection, offer/answer, ICE, a real call log | 1 |
| 03 | [Signaling](03-signaling.md): our WebSocket protocol, glare, Go concurrency | 1 |
| 04 | Mesh group calls, and where they break | 3 *(coming)* |
| 05 | Building an SFU: RTP, RTCP, tracks, keyframes | 4 *(coming)* |
| 06 | NAT traversal & TURN | 5 *(coming)* |
| 07 | Bandwidth, simulcast, congestion control | 8 *(coming)* |
| 08 | Scaling & production | 8 *(coming)* |

**[Glossary](glossary.md):** the full form and a one-line meaning for every term. Look
up anything you meet there.

**Suggested reading order for a beginner:** 01 → glossary (skim) → 00 → then each
phase's doc as we build it.
