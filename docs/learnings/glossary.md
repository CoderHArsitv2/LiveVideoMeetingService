# Glossary

Every term and abbreviation used in this project, with its full form and a one-line
meaning. Grouped by topic; new terms are added as each phase introduces them.

For the story of how these fit together, read
[01: Streaming concepts in plain English](01-streaming-concepts-in-plain-english.md).

---

## WebRTC core
| Short | Full form | One-line meaning |
|---|---|---|
| **WebRTC** | Web Real-Time Communication | The browser's built-in toolkit for live video, audio and data |
| **SDP** | Session Description Protocol | The "here's what I can do" note: codecs, encryption keys, etc. |
| **Offer / Answer** | *(not abbreviations)* | The SDP sent by the caller / the SDP sent back by the callee |
| **ICE** | Interactive Connectivity Establishment | The process of trying every possible address until one connects |
| **ICE candidate** | *(not an abbreviation)* | One possible address (local, public or relay) where a peer might be reached |
| **STUN** | Session Traversal Utilities for NAT | A server that tells you your public address |
| **TURN** | Traversal Using Relays around NAT | The backup relay server when a direct connection is blocked |
| **NAT** | Network Address Translation | How your router hides many private devices behind one public address |
| **DTLS** | Datagram Transport Layer Security | How WebRTC swaps encryption keys over UDP |
| **Signaling** | *(not an abbreviation)* | Exchanging SDP and ICE candidates through a server so two peers can find each other |
| **Peer** | *(not an abbreviation)* | One participant's connection endpoint (a browser, or our SFU) |
| **Track** | *(not an abbreviation)* | One stream of audio *or* video (camera, mic, screen) |
| **DataChannel** | *(not an abbreviation)* | Sends text or data, like chat messages, over WebRTC |
| **Glare** | *(not an abbreviation)* | Both peers send offers at the same moment. We avoid it: the newcomer always offers |
| **Trickle ICE** | *(not an abbreviation)* | Sending ICE candidates one by one as they're found, instead of all at the end |
| **host candidate** | *(not an abbreviation)* | Your device's own (local network) address |
| **srflx candidate** | server reflexive | Your public address, as seen by a STUN server |
| **prflx candidate** | peer reflexive | An address discovered during the connectivity checks themselves |
| **relay candidate** | *(not an abbreviation)* | An address on a TURN server |
| **m-line / m= section** | media line | One section of an SDP describing one track (audio or video) |
| **BUNDLE** | *(not an abbreviation)* | Send all tracks over one connection/port instead of one per track |
| **Transceiver** | transmitter + receiver | The pair of sender + receiver for one m-line inside an RTCPeerConnection |

## Group-call topologies
| Short | Full form | One-line meaning |
|---|---|---|
| **Mesh** | *(not an abbreviation)* | Everyone connects to everyone |
| **SFU** | Selective Forwarding Unit | Server that receives each video once and forwards copies (the "post office") |
| **MCU** | Multipoint Control Unit | Server that decodes everyone's video and mixes it into one picture (the "TV studio") |
| **P2P** | Peer-to-Peer | Two devices talking directly, with no server in the middle |

## Sending media over the network
| Short | Full form | One-line meaning |
|---|---|---|
| **UDP** | User Datagram Protocol | Fast, "paper plane" delivery. No guarantee, no waiting |
| **TCP** | Transmission Control Protocol | Reliable, "registered post" delivery. Ordered and resent if lost |
| **IP** | Internet Protocol | The addressing system of the internet |
| **RTP** | Real-time Transport Protocol | The numbered envelopes that carry video and audio |
| **RTCP** | RTP Control Protocol | The feedback channel ("I lost packets", "send a keyframe") |
| **SRTP** | Secure Real-time Transport Protocol | Encrypted RTP. WebRTC always uses it |
| **SRTCP** | Secure RTCP | Encrypted RTCP |
| **SSRC** | Synchronization Source | An ID number on each stream, so the SFU knows whose video a packet is |
| **PLI** | Picture Loss Indication | "My picture is broken, send me a full frame (keyframe)" |
| **NACK** | Negative Acknowledgement | "I'm missing packet #57, please resend it" |
| **FEC** | Forward Error Correction | Sending a little extra data so lost packets can be rebuilt without resending |
| **MTU** | Maximum Transmission Unit | The largest packet size a network allows (~1,500 bytes) |
| **Packet** | *(not an abbreviation)* | A small chunk of data sent over the network (~1,200 bytes for RTP) |

## Video and audio compression
| Short | Full form | One-line meaning |
|---|---|---|
| **Codec** | Coder–Decoder | The "zip tool" that compresses and decompresses media |
| **VP8 / VP9** | *(no official full form; named after the "VP" codec series from On2 Technologies, now owned by Google)* | Free video codecs, widely used in WebRTC |
| **H.264** | Also called **AVC**: Advanced Video Coding | The most widely supported video codec |
| **AV1** | AOMedia Video 1 (AOMedia = Alliance for Open Media) | A newer free codec with better compression; heavier on CPU |
| **Opus** | *(not an abbreviation)* | The standard audio codec in WebRTC |
| **I-frame** | Intra-coded frame | The keyframe: a full picture. Decoding can start from it |
| **P-frame** | Predicted frame | A delta frame: only the changes since the previous frame |
| **B-frame** | Bi-directional predicted frame | Uses both past and future frames. Usually not used in live calls (adds delay) |
| **Simulcast** | Simultaneous broadcast | Uploading the same video in several sizes at once |

## Quality and measurements
| Short | Full form | One-line meaning |
|---|---|---|
| **bps / kbps / Mbps** | bits / kilobits / megabits per second | How much data flows per second |
| **Bitrate** | *(not an abbreviation)* | Bits per second of encoded media. More bitrate means better quality but needs more bandwidth |
| **fps** | frames per second | How smooth the video is |
| **ms** | milliseconds | 1/1000th of a second. Latency is measured in these |
| **Latency** | *(not an abbreviation)* | Delay from capture on one side to display on the other. Under 150 ms feels live |
| **Jitter** | *(not an abbreviation)* | Variation in how long packets take to arrive |
| **Jitter buffer** | *(not an abbreviation)* | Receiver-side waiting area that smooths jitter and reorders packets |
| **Packet loss** | *(not an abbreviation)* | Share of packets that never arrive. Under 2% is fine |
| **BWE** | Bandwidth Estimation | Guessing how much internet speed is available right now |
| **REMB** | Receiver Estimated Maximum Bitrate | The receiver says "I can only handle this much" |
| **TWCC** | Transport-Wide Congestion Control | A newer, more accurate way to detect slow networks |

## Other streaming technologies (for comparison)
| Short | Full form | One-line meaning |
|---|---|---|
| **HLS** | HTTP Live Streaming | Apple's chunk-based streaming. Scales hugely, 6–30 s delay |
| **DASH** | Dynamic Adaptive Streaming over HTTP | The open-standard alternative to HLS |
| **RTMP** | Real-Time Messaging Protocol | Older protocol for sending a stream into a server (e.g. OBS → Twitch) |
| **CDN** | Content Delivery Network | Servers worldwide that cache and serve content close to users |

## Browser APIs
| Name | What it is |
|---|---|
| **getUserMedia** | Asks the user for camera/mic. Returns a MediaStream. Needs HTTPS or localhost |
| **MediaStream** | A bundle of tracks (e.g. 1 audio + 1 video) |
| **MediaStreamTrack** | One audio or video source. `.enabled` = mute, `.stop()` = release the device |
| **RTCPeerConnection** | One WebRTC connection to one other peer |
| **srcObject** | The `<video>` property for attaching a MediaStream |
| **getStats()** | Live numbers from a connection: bitrate, round trip, packet loss, chosen candidates |
| **Secure context** | A page loaded over HTTPS or from localhost. Required for camera access |
| **Autoplay policy** | Browsers block sound until the user interacts with the page |
| **chrome://webrtc-internals** | Chrome's built-in page showing every WebRTC detail |

## Web and backend
| Short | Full form | One-line meaning |
|---|---|---|
| **HTTP / HTTPS** | HyperText Transfer Protocol (Secure) | How browsers talk to servers. The camera only works on HTTPS |
| **TLS** | Transport Layer Security | The encryption behind HTTPS |
| **WebSocket** | *(not an abbreviation)* | A connection that stays open for instant two-way messages. We use it for signaling |
| **API** | Application Programming Interface | The set of URLs and functions other code can call |
| **REST** | Representational State Transfer | A common style for designing APIs over HTTP |
| **JSON** | JavaScript Object Notation | The text format for our API messages |
| **JWT** | JSON Web Token | A signed "entry pass" that proves someone may join a room |
| **CORS** | Cross-Origin Resource Sharing | The browser rule that controls which websites may call our API |
| **SDK** | Software Development Kit | Our future JS library that other websites use to embed meetings |
| **ORM** | Object-Relational Mapping | Using Go structs instead of writing SQL by hand |
| **GORM** | Go ORM | The ORM library we use |
| **SQL** | Structured Query Language | The language databases understand |
| **DB** | Database | Postgres, in our case |
| **Gin** | *(not an abbreviation)* | The Go web framework we use |
| **Middleware** | *(not an abbreviation)* | Code that wraps every HTTP request (logging, auth, CORS…) |
| **Structured logging** | *(not an abbreviation)* | Logs made of key/value fields (`room=abc`) instead of plain text |
| **Graceful shutdown** | *(not an abbreviation)* | Finishing in-flight work before the process exits |
| **Connection pool** | *(not an abbreviation)* | A set of reusable DB connections, instead of opening one per request |
| **UUID** | Universally Unique Identifier | A random ID like `3f2b…`; we use them for peer IDs |
| **Goroutine** | *(not an abbreviation)* | A lightweight Go thread. Each WebSocket gets two |
| **Channel (Go)** | *(not an abbreviation)* | A queue for passing values between goroutines. Sending on a closed one panics |
| **Mutex** | mutual exclusion | A lock so only one goroutine touches shared data at a time |
| **Race detector** | *(not an abbreviation)* | `go test -race`: catches unsafe concurrent access |
| **Ping / pong** | *(not an abbreviation)* | WebSocket keep-alive messages that detect dead connections |
| **Upgrade** | *(not an abbreviation)* | Turning an HTTP request into a WebSocket |

## Release and hosting
| Short | Full form | One-line meaning |
|---|---|---|
| **CI / CD** | Continuous Integration / Continuous Delivery (or Deployment) | Automatic checks on every change / automatic deploys |
| **PR** | Pull Request | A proposed change, reviewed before merging |
| **VM** | Virtual Machine | A computer rented in the cloud |
| **VPS** | Virtual Private Server | Same thing as a VM, sold as a simple monthly plan |
| **vCPU** | virtual Central Processing Unit | A share of a CPU core on a cloud machine |
| **RAM** | Random Access Memory | Short-term memory of a computer |
| **SSH** | Secure Shell | Logging into a remote server from your terminal |
| **AWS** | Amazon Web Services | Amazon's cloud |
| **EC2** | Elastic Compute Cloud | AWS's virtual machines |
| **ECS** | Elastic Container Service | AWS's service for running Docker containers |
| **GHCR** | GitHub Container Registry | Where our Docker images will be stored |
| **Egress** | *(not an abbreviation)* | Data going **out** of a server. Cloud providers charge for it |
| **NAT 1:1 IP mapping** | *(see NAT above)* | Telling the SFU its public IP when it only sees a private one inside a VM |
| **Draining** | *(not an abbreviation)* | Letting a server finish its live calls before shutting it down |
