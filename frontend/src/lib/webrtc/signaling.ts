import { PROTOCOL_VERSION, type SignalMessage } from "./protocol";

/**
 * A thin wrapper around a WebSocket that speaks our signaling protocol.
 * It knows nothing about WebRTC: it only sends and receives JSON notes.
 */
export class SignalingClient {
  private ws: WebSocket | null = null;
  private readonly url: string;

  onMessage: (msg: SignalMessage) => void = () => {};
  onSend: (msg: SignalMessage) => void = () => {};
  onClose: () => void = () => {};

  constructor(url: string) {
    this.url = url;
  }

  /** Opens the socket; resolves once connected. */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      let opened = false;

      ws.onopen = () => {
        opened = true;
        resolve();
      };
      ws.onerror = () => {
        if (!opened) reject(new Error(`Could not reach the signaling server at ${this.url}`));
      };
      ws.onmessage = (ev) => {
        try {
          this.onMessage(JSON.parse(ev.data as string) as SignalMessage);
        } catch {
          console.warn("ignoring non-JSON signaling message", ev.data);
        }
      };
      ws.onclose = () => {
        if (opened) this.onClose();
      };
    });
  }

  send(msg: Omit<SignalMessage, "v">) {
    const full: SignalMessage = { v: PROTOCOL_VERSION, ...msg };
    this.onSend(full);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(full));
    }
  }

  /** Closes on purpose (no onClose callback). */
  close() {
    if (!this.ws) return;
    this.ws.onclose = null;
    this.ws.close();
    this.ws = null;
  }
}
