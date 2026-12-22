"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { API_URL } from "@/lib/config";

type Health = { status: string; database: string; uptime: string };

export default function Home() {
  const router = useRouter();
  const [roomId, setRoomId] = useState("");
  const [health, setHealth] = useState<Health | null>(null);
  const [backendDown, setBackendDown] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((r) => r.json())
      .then((body) => setHealth(body.data))
      .catch(() => setBackendDown(true));
  }, []);

  const newMeeting = () => router.push(`/room/${crypto.randomUUID().slice(0, 8)}`);

  const joinExisting = (e: FormEvent) => {
    e.preventDefault();
    const id = roomId.trim();
    if (id) router.push(`/room/${encodeURIComponent(id)}`);
  };

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 p-8">
      <div className="text-center">
        <h1 className="text-3xl font-semibold">Live Video Meeting</h1>
        <p className="mt-2 text-zinc-500">Self-hosted WebRTC calls. Phase 1: 1:1 calls.</p>
      </div>

      <div className="flex w-full max-w-sm flex-col gap-4">
        <button
          onClick={newMeeting}
          className="rounded-lg bg-emerald-600 px-4 py-3 font-medium text-white hover:bg-emerald-500"
        >
          New meeting
        </button>
        <form onSubmit={joinExisting} className="flex gap-2">
          <input
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            placeholder="Enter a room code"
            className="flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
          />
          <button className="rounded-lg border border-zinc-300 px-4 py-2 dark:border-zinc-700">Join</button>
        </form>
      </div>

      <div className="font-mono text-xs text-zinc-500">
        backend:{" "}
        {backendDown ? (
          <span className="text-red-500">unreachable (is `go run ./cmd/server` running?)</span>
        ) : health ? (
          <span className={health.status === "ok" ? "text-emerald-500" : "text-amber-500"}>
            {health.status} · db {health.database} · up {health.uptime}
          </span>
        ) : (
          "checking…"
        )}
      </div>
    </main>
  );
}
