// Values prefixed with NEXT_PUBLIC_ are baked into the browser bundle.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

// Signaling WebSocket: same host as the API, ws:// instead of http:// (wss:// for https://).
export const WS_URL = API_URL.replace(/^http/, "ws") + "/ws";

// ICE servers the browser uses to discover how it can be reached.
// STUN = "tell me my public address". Google runs free public STUN servers.
// We'll add our own TURN server (relay for strict networks) in Phase 5.
export const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
