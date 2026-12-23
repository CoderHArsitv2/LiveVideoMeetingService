"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CallSession, type CallStatus, type LogEntry, type RemotePeer } from "@/lib/webrtc/call";
import { ICE_SERVERS, WS_URL } from "@/lib/config";

const MAX_LOG = 200;

/** React wrapper around CallSession: turns its events into state. */
export function useCall(roomId: string) {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [peers, setPeers] = useState<RemotePeer[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<CallSession | null>(null);

  const join = useCallback(
    (name: string, localStream: MediaStream | null) => {
      sessionRef.current?.leave();
      setError(null);
      setLog([]);
      const session = new CallSession({
        wsUrl: WS_URL,
        roomId,
        name,
        localStream,
        iceServers: ICE_SERVERS,
        events: {
          onStatus: setStatus,
          onPeers: setPeers,
          onError: setError,
          onLog: (e) => setLog((prev) => [...prev.slice(-(MAX_LOG - 1)), e]),
        },
      });
      sessionRef.current = session;
      void session.start();
    },
    [roomId],
  );

  const leave = useCallback(() => {
    sessionRef.current?.leave();
    sessionRef.current = null;
  }, []);

  // Leaving the page = leaving the call.
  useEffect(() => () => sessionRef.current?.leave(), []);

  return { status, peers, log, error, join, leave };
}
