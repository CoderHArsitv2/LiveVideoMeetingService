"use client";

import { useEffect, useState } from "react";
import { readStats, type ConnectionStats, type StatsSample } from "@/lib/webrtc/stats";

const pathLabel: Record<string, string> = {
  host: "direct (same network)",
  srflx: "direct (via public IP / STUN)",
  prflx: "direct (discovered during checks)",
  relay: "relayed (TURN)",
};

/** Polls getStats() every 2s and shows the numbers that matter. */
export function PeerStats({ pc, name }: { pc: RTCPeerConnection; name: string }) {
  const [stats, setStats] = useState<ConnectionStats | null>(null);

  useEffect(() => {
    let prev: StatsSample | null = null;
    let stopped = false;
    const tick = async () => {
      try {
        const { stats: s, sample } = await readStats(pc, prev);
        prev = sample;
        if (!stopped) setStats(s);
      } catch {
        /* pc closed */
      }
    };
    void tick();
    const id = setInterval(tick, 2000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [pc]);

  const v = stats?.video;
  const rows: [string, string][] = [
    ["Path", stats?.localType ? `${pathLabel[stats.localType] ?? stats.localType} · ${stats.protocol ?? ""}` : "…"],
    ["Candidates", stats?.localType ? `local ${stats.localType} ↔ remote ${stats.remoteType}` : "…"],
    ["Round trip", stats?.rttMs !== undefined ? `${stats.rttMs} ms` : "…"],
    ["Video in", v?.width ? `${v.width}×${v.height} @ ${v.fps ?? "?"} fps` : "…"],
    ["Video bitrate", v?.kbps !== undefined ? `${v.kbps} kbps` : "…"],
    ["Audio bitrate", stats?.audioKbps !== undefined ? `${stats.audioKbps} kbps` : "…"],
    ["Video packets lost", v?.packetsLost !== undefined ? String(v.packetsLost) : "…"],
  ];

  return (
    <div className="rounded-lg border border-zinc-800 p-3 text-xs">
      <div className="mb-2 font-medium text-zinc-200">Connection to {name}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-zinc-500">{k}</dt>
            <dd className="text-zinc-200">{val}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
