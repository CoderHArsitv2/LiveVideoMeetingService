"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLocalMedia } from "@/hooks/useLocalMedia";
import { useCall } from "@/hooks/useCall";
import { VideoTile } from "@/components/VideoTile";
import { SignalingLog } from "@/components/SignalingLog";
import { PeerStats } from "@/components/PeerStats";

const NAME_KEY = "meet:name";

export function RoomClient() {
  const { roomId } = useParams<{ roomId: string }>();
  const media = useLocalMedia();
  const call = useCall(roomId);
  const [myName, setMyName] = useState("");
  const [copied, setCopied] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  // Prefill the name from last time (uncontrolled input; no extra render).
  useEffect(() => {
    if (nameInput.current) nameInput.current.value = localStorage.getItem(NAME_KEY) ?? "";
  }, []);

  const inCall = call.status === "connecting" || call.status === "joined";

  const join = (e: FormEvent) => {
    e.preventDefault();
    const name = nameInput.current?.value.trim() || "Guest";
    localStorage.setItem(NAME_KEY, name);
    setMyName(name);
    call.join(name, media.stream);
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href="/" className="font-semibold">
          Live Video Meeting
        </Link>
        <div className="flex items-center gap-2 text-sm">
          <span className="font-mono text-zinc-500">room: {roomId}</span>
          <button onClick={copyLink} className="rounded border border-zinc-700 px-2 py-1">
            {copied ? "Copied!" : "Copy invite link"}
          </button>
        </div>
      </header>

      {media.error && <Banner kind="warn">{media.error}</Banner>}
      {call.error && <Banner kind="error">{call.error}</Banner>}

      <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_340px]">
        {/* ---- videos ---- */}
        <section className="flex flex-col gap-4">
          <div className={`grid gap-4 ${inCall ? "sm:grid-cols-2" : ""}`}>
            <VideoTile
              stream={media.stream}
              label={inCall ? `${myName} (you)` : "Preview"}
              muted
              mirrored
              videoOff={!media.camOn}
            />
            {inCall && call.peers.length === 0 && (
              <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-zinc-700 p-4 text-center text-sm text-zinc-500">
                {call.status === "connecting"
                  ? "Connecting to signaling server…"
                  : "Waiting for someone to join. Share the invite link, or open it in another tab."}
              </div>
            )}
            {call.peers.map((p) => (
              <VideoTile key={p.id} stream={p.stream} label={p.name} status={p.connectionState} />
            ))}
          </div>

          {/* ---- controls ---- */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <ToggleButton on={media.micOn} onClick={media.toggleMic} onLabel="Mic on" offLabel="Mic off" />
            <ToggleButton on={media.camOn} onClick={media.toggleCam} onLabel="Camera on" offLabel="Camera off" />
            {inCall ? (
              <button onClick={call.leave} className="rounded-full bg-red-600 px-5 py-2 font-medium text-white hover:bg-red-500">
                Leave
              </button>
            ) : (
              <form onSubmit={join} className="flex gap-2">
                <input
                  ref={nameInput}
                  placeholder="Your name"
                  maxLength={40}
                  className="rounded-full border border-zinc-700 bg-transparent px-4 py-2"
                />
                <button className="rounded-full bg-emerald-600 px-5 py-2 font-medium text-white hover:bg-emerald-500">
                  {call.status === "left" || call.status === "error" ? "Rejoin" : "Join"}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* ---- learning panel ---- */}
        <aside className="flex flex-col gap-3">
          <div>
            <div className="mb-1 text-sm font-medium">Signaling log</div>
            <SignalingLog entries={call.log} />
            <p className="mt-1 text-xs text-zinc-500">→ sent to server · ← received · • local event</p>
          </div>
          {call.peers.map((p) => (
            <PeerStats key={p.id} pc={p.pc} name={p.name} />
          ))}
          <p className="text-xs text-zinc-500">
            Tip: open <span className="font-mono">chrome://webrtc-internals</span> in another tab for every detail.
          </p>
        </aside>
      </div>
    </main>
  );
}

function Banner({ kind, children }: { kind: "warn" | "error"; children: React.ReactNode }) {
  const cls = kind === "error" ? "border-red-700 bg-red-950/40 text-red-300" : "border-amber-700 bg-amber-950/40 text-amber-300";
  return <div className={`rounded-lg border px-4 py-2 text-sm ${cls}`}>{children}</div>;
}

function ToggleButton(props: { on: boolean; onClick: () => void; onLabel: string; offLabel: string }) {
  return (
    <button
      onClick={props.onClick}
      className={`rounded-full px-4 py-2 text-sm ${props.on ? "bg-zinc-800 text-white" : "bg-red-900/60 text-red-200"}`}
    >
      {props.on ? props.onLabel : props.offLabel}
    </button>
  );
}
