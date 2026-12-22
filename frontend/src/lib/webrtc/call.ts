/**
 * CallSession: the heart of the client. Plain TypeScript (no React), so the
 * same code can power our future embeddable SDK.
 *
 * The flow for a 1:1 call (A is already in the room, B joins):
 *
 *   B ──join──────────────► server ──joined {peers:[A]}──► B
 *                           server ──peer-joined {B}─────► A
 *   B: create RTCPeerConnection, add camera tracks, createOffer()
 *   B ──offer (SDP)──────► server ──────────────────────► A
 *   A: setRemoteDescription(offer), createAnswer()
 *   A ──answer (SDP)─────► server ──────────────────────► B
 *   A ⇄ B: ice-candidate messages, both directions, as addresses are discovered
 *   ICE finds a working address pair → DTLS handshake → media flows DIRECTLY A⇄B
 *
 * Rule: the NEWCOMER makes the offers. That way two peers never send each
 * other offers at the same moment ("glare").
 *
 * Peers are kept in a Map so the same code works for group (mesh) calls in Phase 3.
 */
import { SignalingClient } from "./signaling";
import type { ErrorPayload, JoinedPayload, PeerInfo, SignalMessage } from "./protocol";

export type CallStatus = "idle" | "connecting" | "joined" | "left" | "error";

export interface LogEntry {
  id: number;
  at: number;
  dir: "in" | "out" | "info";
  type: string;
  detail?: string;
}

export interface RemotePeer {
  id: string;
  name: string;
  stream: MediaStream | null;
  connectionState: RTCPeerConnectionState;
  pc: RTCPeerConnection;
}

export interface CallEvents {
  onStatus(status: CallStatus): void;
  onPeers(peers: RemotePeer[]): void;
  onLog(entry: LogEntry): void;
  onError(message: string): void;
}

export interface CallOptions {
  wsUrl: string;
  roomId: string;
  name: string;
  localStream: MediaStream | null;
  iceServers: RTCIceServer[];
  events: CallEvents;
}

interface PeerEntry {
  info: PeerInfo;
  pc: RTCPeerConnection;
  stream: MediaStream | null;
  // ICE candidates can arrive before the offer/answer they belong to has been
  // applied. addIceCandidate() would fail then, so we park them here.
  pendingCandidates: RTCIceCandidateInit[];
}

export class CallSession {
  private readonly opts: CallOptions;
  private readonly signaling: SignalingClient;
  private readonly peers = new Map<string, PeerEntry>();
  // Incoming messages are processed one at a time, in order. Handlers are
  // async (setRemoteDescription etc.), and letting them overlap causes subtle
  // ordering bugs, e.g. a candidate being applied before its offer.
  private queue: Promise<void> = Promise.resolve();
  private logSeq = 0;
  private ended = false;

  constructor(opts: CallOptions) {
    this.opts = opts;
    this.signaling = new SignalingClient(opts.wsUrl);
  }

  private get events() {
    return this.opts.events;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  async start() {
    this.events.onStatus("connecting");
    this.signaling.onSend = (m) => this.logMessage("out", m);
    this.signaling.onMessage = (m) => {
      this.logMessage("in", m);
      this.queue = this.queue
        .then(() => this.handle(m))
        .catch((err: unknown) => this.info("error", `handling ${m.type}: ${String(err)}`));
    };
    this.signaling.onClose = () => {
      if (this.ended) return;
      // Fun fact worth seeing: media is peer-to-peer, so an open call KEEPS
      // WORKING even if the signaling server goes away. Only joining/leaving breaks.
      this.info("signaling", "disconnected from server. Existing calls continue (media is P2P)");
      this.events.onError("Lost connection to the server. Your current call continues, but nobody new can join.");
    };

    try {
      await this.signaling.connect();
    } catch (err) {
      this.fail(err instanceof Error ? err.message : String(err));
      return;
    }
    this.signaling.send({ type: "join", roomId: this.opts.roomId, payload: { name: this.opts.name } });
  }

  leave() {
    if (this.ended) return;
    this.ended = true;
    this.signaling.send({ type: "leave" });
    this.signaling.close();
    for (const id of [...this.peers.keys()]) this.removePeer(id);
    this.events.onStatus("left");
  }

  // ---------------------------------------------------------------------------
  // Incoming signaling messages
  // ---------------------------------------------------------------------------

  private async handle(msg: SignalMessage) {
    if (this.ended) return;
    const from = msg.from ?? "";

    switch (msg.type) {
      case "joined": {
        const { peers } = msg.payload as JoinedPayload;
        this.events.onStatus("joined");
        // We are the newcomer → we call everyone already here.
        for (const info of peers) {
          const entry = this.createPeer(info, true);
          await this.makeOffer(entry);
        }
        break;
      }

      case "peer-joined": {
        // Someone new arrived. Prepare a connection and wait for their offer.
        this.createPeer(msg.payload as PeerInfo, false);
        break;
      }

      case "offer": {
        const entry = this.peers.get(from) ?? this.createPeer({ id: from, name: "Guest" }, false);
        const { pc } = entry;
        // 1. "Here's what the other side can do."
        await pc.setRemoteDescription(msg.payload as RTCSessionDescriptionInit);
        await this.flushCandidates(entry);
        // 2. Build our reply, picking what both sides support (codecs etc.).
        const answer = await pc.createAnswer();
        // 3. Apply it locally. This also starts ICE gathering on our side.
        await pc.setLocalDescription(answer);
        this.signaling.send({ type: "answer", to: from, payload: pc.localDescription?.toJSON() });
        break;
      }

      case "answer": {
        const entry = this.peers.get(from);
        if (!entry) return;
        await entry.pc.setRemoteDescription(msg.payload as RTCSessionDescriptionInit);
        await this.flushCandidates(entry);
        break;
      }

      case "ice-candidate": {
        const entry = this.peers.get(from);
        if (!entry) return;
        const candidate = msg.payload as RTCIceCandidateInit;
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(candidate);
        } else {
          entry.pendingCandidates.push(candidate);
        }
        break;
      }

      case "peer-left": {
        this.removePeer((msg.payload as { id: string }).id);
        break;
      }

      case "error": {
        const err = msg.payload as ErrorPayload;
        if (err.code === "room_full") {
          this.fail("This room is full. Calls are 1:1 for now; group calls arrive in Phase 3.");
        } else {
          this.events.onError(err.message);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // RTCPeerConnection management
  // ---------------------------------------------------------------------------

  /** One RTCPeerConnection per remote person. */
  private createPeer(info: PeerInfo, initiator: boolean): PeerEntry {
    const existing = this.peers.get(info.id);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.opts.iceServers });
    const entry: PeerEntry = { info, pc, stream: null, pendingCandidates: [] };
    this.peers.set(info.id, entry);

    // Send our camera + mic. Each track becomes an "m=" section in the SDP.
    const local = this.opts.localStream;
    if (local) {
      for (const track of local.getTracks()) pc.addTrack(track, local);
    } else if (initiator) {
      // No camera/mic permission: still ask to RECEIVE audio + video.
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.addTransceiver("video", { direction: "recvonly" });
    }

    // The browser discovers ways it can be reached (local IP, public IP via
    // STUN...). Each one is an ICE candidate; we send each to the other peer.
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.signaling.send({ type: "ice-candidate", to: info.id, payload: candidate.toJSON() });
      } else {
        this.info("ice", `finished gathering candidates for ${info.name}`);
      }
    };

    // Remote media arrived! Attach it to a <video> element via the stream.
    pc.ontrack = (ev) => {
      if (ev.streams[0]) {
        entry.stream = ev.streams[0];
      } else {
        entry.stream ??= new MediaStream();
        entry.stream.addTrack(ev.track);
      }
      this.info("track", `receiving ${ev.track.kind} from ${info.name}`);
      this.emitPeers();
    };

    // ICE state: new → checking → connected (or failed if no path works).
    pc.oniceconnectionstatechange = () => this.info("ice", `${info.name}: ${pc.iceConnectionState}`);
    // Overall state (ICE + DTLS): new → connecting → connected / failed / closed.
    pc.onconnectionstatechange = () => {
      this.info("connection", `${info.name}: ${pc.connectionState}`);
      this.emitPeers();
    };

    this.emitPeers();
    return entry;
  }

  private async makeOffer(entry: PeerEntry) {
    const { pc, info } = entry;
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.signaling.send({ type: "offer", to: info.id, payload: pc.localDescription?.toJSON() });
  }

  private async flushCandidates(entry: PeerEntry) {
    for (const c of entry.pendingCandidates.splice(0)) {
      await entry.pc.addIceCandidate(c);
    }
  }

  private removePeer(id: string) {
    const entry = this.peers.get(id);
    if (!entry) return;
    entry.pc.close();
    this.peers.delete(id);
    this.info("peer", `${entry.info.name} left`);
    this.emitPeers();
  }

  private emitPeers() {
    this.events.onPeers(
      [...this.peers.values()].map((e) => ({
        id: e.info.id,
        name: e.info.name,
        stream: e.stream,
        connectionState: e.pc.connectionState,
        pc: e.pc,
      })),
    );
  }

  private fail(message: string) {
    this.events.onError(message);
    this.leave();
    this.events.onStatus("error");
  }

  // ---------------------------------------------------------------------------
  // Logging (shown in the "Signaling log" panel, great for learning)
  // ---------------------------------------------------------------------------

  private info(type: string, detail: string) {
    this.events.onLog({ id: ++this.logSeq, at: Date.now(), dir: "info", type, detail });
  }

  private logMessage(dir: "in" | "out", m: SignalMessage) {
    this.events.onLog({ id: ++this.logSeq, at: Date.now(), dir, type: m.type, detail: describe(m) });
  }
}

/** A short human summary of a signaling message for the log panel. */
function describe(m: SignalMessage): string | undefined {
  const p = m.payload as Record<string, unknown> | undefined;
  switch (m.type) {
    case "offer":
    case "answer": {
      const sdp = String(p?.sdp ?? "");
      const media = [...sdp.matchAll(/^m=(\w+)/gm)].map((x) => x[1]).join(" + ");
      return `SDP ${sdp.length} bytes, media: ${media || "none"}`;
    }
    case "ice-candidate": {
      // e.g. "candidate:842163049 1 udp 1677729535 203.0.113.7 54321 typ srflx ..."
      const c = String(p?.candidate ?? "");
      const typ = c.match(/ typ (\w+)/)?.[1];
      const proto = c.match(/ (udp|tcp) /i)?.[1];
      const label: Record<string, string> = { host: "local network", srflx: "public, via STUN", relay: "TURN relay" };
      return typ ? `${typ} (${label[typ] ?? typ}) over ${proto ?? "?"}` : "end of candidates";
    }
    case "joined":
      return `${(p?.peers as unknown[] | undefined)?.length ?? 0} peer(s) already here`;
    case "peer-joined":
      return String(p?.name ?? "");
    case "error":
      return String(p?.message ?? "");
    case "join":
      return `room "${m.roomId}" as ${String(p?.name ?? "")}`;
    default:
      return undefined;
  }
}
