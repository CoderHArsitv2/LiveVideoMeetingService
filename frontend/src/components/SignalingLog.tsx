"use client";

import { useEffect, useRef } from "react";
import type { LogEntry } from "@/lib/webrtc/call";

const arrow = { in: "←", out: "→", info: "•" } as const;
const color = { in: "text-sky-400", out: "text-emerald-400", info: "text-zinc-400" } as const;

/** Live list of every signaling message sent (→) and received (←). */
export function SignalingLog({ entries }: { entries: LogEntry[] }) {
  const bottom = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers make scrollIntoView() return a Promise, and an
  // effect must return nothing or a cleanup function, never a Promise.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [entries]);

  return (
    <div className="h-72 overflow-y-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs leading-relaxed">
      {entries.length === 0 && <div className="text-zinc-500">No messages yet.</div>}
      {entries.map((e) => (
        <div key={e.id} className={color[e.dir]}>
          <span className="text-zinc-600">{new Date(e.at).toLocaleTimeString([], { hour12: false })}</span>{" "}
          {arrow[e.dir]} <span className="font-semibold">{e.type}</span>
          {e.detail && <span className="text-zinc-400">: {e.detail}</span>}
        </div>
      ))}
      <div ref={bottom} />
    </div>
  );
}
