"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Asks the browser for camera + microphone (getUserMedia) and exposes
 * mute / camera-off toggles.
 *
 * getUserMedia only works in a "secure context": https:// or http://localhost.
 */
export function useLocalMedia() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let acquired: MediaStream | null = null;

    requestMedia()
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        acquired = s;
        setStream(s);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(explainMediaError(err));
      });

    return () => {
      cancelled = true;
      // stop() releases the hardware: the camera light turns off.
      acquired?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // `enabled = false` keeps the track (and the connection) alive but sends
  // silence / black frames. Different from stop(), which ends the track for good.
  const toggleMic = useCallback(() => {
    const next = !micOn;
    stream?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  }, [stream, micOn]);

  const toggleCam = useCallback(() => {
    const next = !camOn;
    stream?.getVideoTracks().forEach((t) => (t.enabled = next));
    setCamOn(next);
  }, [stream, camOn]);

  return { stream, error, micOn, camOn, toggleMic, toggleCam };
}

function requestMedia(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error("insecure"));
  }
  return navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
}

function explainMediaError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  if (message === "insecure") return "Camera needs HTTPS (or localhost). Open this page over https://.";
  if (name === "NotAllowedError") return "Camera/mic permission was denied. Allow it in the browser's address bar and reload.";
  if (name === "NotFoundError") return "No camera or microphone found.";
  if (name === "NotReadableError") return "Camera is in use by another app (or another browser).";
  return `Could not start camera: ${message}`;
}
