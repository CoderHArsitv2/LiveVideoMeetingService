// Signaling message format. Must match backend/pkg/signaling/message.go.

export const PROTOCOL_VERSION = 1;

export type MessageType =
  | "join" // → server: put me in a room
  | "leave" // → server: I'm leaving
  | "joined" // ← server: you're in; here's who's already here
  | "peer-joined" // ← server: someone new arrived (they will send YOU an offer)
  | "peer-left" // ← server: someone left
  | "offer" // ↔ relayed: SDP offer
  | "answer" // ↔ relayed: SDP answer
  | "ice-candidate" // ↔ relayed: one network address to try
  | "error"; // ← server: something went wrong

export interface SignalMessage {
  v: number;
  type: MessageType;
  roomId?: string;
  from?: string; // set by the server
  to?: string; // which peer a relayed message is for
  payload?: unknown;
}

export interface PeerInfo {
  id: string;
  name: string;
}

export interface JoinedPayload {
  selfId: string;
  peers: PeerInfo[];
}

export interface ErrorPayload {
  code: string;
  message: string;
}
