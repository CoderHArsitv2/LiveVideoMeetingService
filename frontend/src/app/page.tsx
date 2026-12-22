"use client";

import { useEffect, useState } from "react";
import { API_URL } from "@/lib/config";

type Health = { status: string; database: string; uptime: string };

// Phase 0 landing page: proves the frontend can reach the Go backend.
export default function Home() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((r) => r.json())
      .then((body) => setHealth(body.data))
      .catch(() => setError("Backend not reachable. Is `go run ./cmd/server` running?"));
  }, []);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-3xl font-semibold">Live Video Meeting</h1>
      <p className="text-zinc-500">Self-hosted WebRTC conferencing, built while learning.</p>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 font-mono text-sm min-w-72">
        <div className="mb-2 font-sans font-medium">Backend health</div>
        {error && <div className="text-red-500">{error}</div>}
        {!error && !health && <div>checking…</div>}
        {health && (
          <ul>
            <li>status: {health.status}</li>
            <li>database: {health.database}</li>
            <li>uptime: {health.uptime}</li>
          </ul>
        )}
      </div>
    </main>
  );
}
