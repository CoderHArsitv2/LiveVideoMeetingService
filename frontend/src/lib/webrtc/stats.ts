/**
 * Reads live numbers from an RTCPeerConnection via getStats(): which network
 * path ICE picked, round-trip time, and incoming video quality.
 * Open chrome://webrtc-internals for the full (huge) version of this.
 */

export interface ConnectionStats {
  localType?: string; // host | srflx | prflx | relay
  remoteType?: string;
  protocol?: string; // udp | tcp
  rttMs?: number; // round-trip time
  video?: { width?: number; height?: number; fps?: number; kbps?: number; packetsLost?: number };
  audioKbps?: number;
}

export interface StatsSample {
  at: number;
  videoBytes: number;
  audioBytes: number;
}

type Entry = { id: string; type: string; [key: string]: unknown };
const num = (v: unknown) => (typeof v === "number" ? v : undefined);
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

export async function readStats(
  pc: RTCPeerConnection,
  prev: StatsSample | null,
): Promise<{ stats: ConnectionStats; sample: StatsSample }> {
  const report = await pc.getStats();
  const byId = new Map<string, Entry>();
  report.forEach((s: Entry) => byId.set(s.id, s));

  // Find the candidate pair ICE actually selected.
  let pair: Entry | undefined;
  for (const s of byId.values()) {
    if (s.type === "transport" && str(s.selectedCandidatePairId)) {
      pair = byId.get(str(s.selectedCandidatePairId)!);
    }
  }
  if (!pair) {
    // Firefox: no transport.selectedCandidatePairId
    pair = [...byId.values()].find((s) => s.type === "candidate-pair" && (s.selected === true || (s.nominated === true && s.state === "succeeded")));
  }

  const local = pair ? byId.get(str(pair.localCandidateId) ?? "") : undefined;
  const remote = pair ? byId.get(str(pair.remoteCandidateId) ?? "") : undefined;

  let videoIn: Entry | undefined;
  let audioIn: Entry | undefined;
  for (const s of byId.values()) {
    if (s.type === "inbound-rtp" && s.kind === "video") videoIn = s;
    if (s.type === "inbound-rtp" && s.kind === "audio") audioIn = s;
  }

  const now = Date.now();
  const videoBytes = num(videoIn?.bytesReceived) ?? 0;
  const audioBytes = num(audioIn?.bytesReceived) ?? 0;
  const kbps = (bytes: number, prevBytes: number) =>
    prev && now > prev.at ? Math.max(0, Math.round(((bytes - prevBytes) * 8) / (now - prev.at))) : undefined;

  const rtt = num(pair?.currentRoundTripTime);

  return {
    stats: {
      localType: str(local?.candidateType),
      remoteType: str(remote?.candidateType),
      protocol: str(local?.protocol),
      rttMs: rtt !== undefined ? Math.round(rtt * 1000) : undefined,
      video: videoIn && {
        width: num(videoIn.frameWidth),
        height: num(videoIn.frameHeight),
        fps: num(videoIn.framesPerSecond),
        kbps: kbps(videoBytes, prev?.videoBytes ?? 0),
        packetsLost: num(videoIn.packetsLost),
      },
      audioKbps: audioIn ? kbps(audioBytes, prev?.audioBytes ?? 0) : undefined,
    },
    sample: { at: now, videoBytes, audioBytes },
  };
}
