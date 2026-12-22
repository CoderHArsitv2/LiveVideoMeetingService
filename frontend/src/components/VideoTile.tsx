"use client";

import { useEffect, useRef } from "react";

interface Props {
  stream: MediaStream | null;
  label: string;
  muted?: boolean; // always mute your OWN video, or you'll hear yourself (echo)
  mirrored?: boolean; // selfie view feels natural when mirrored
  status?: string;
  videoOff?: boolean;
}

export function VideoTile({ stream, label, muted, mirrored, status, videoOff }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  // A MediaStream can't go in a `src` attribute; it's attached via srcObject.
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);

  const showVideo = stream && !videoOff;

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-zinc-900">
      <video
        ref={ref}
        autoPlay
        playsInline // iOS: play inline instead of fullscreen
        muted={muted}
        className={`h-full w-full object-cover ${mirrored ? "-scale-x-100" : ""} ${showVideo ? "" : "invisible"}`}
      />
      {!showVideo && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-700 text-2xl font-semibold text-white">
            {label.slice(0, 1).toUpperCase()}
          </div>
        </div>
      )}
      <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-sm text-white">{label}</div>
      {status && (
        <div className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{status}</div>
      )}
    </div>
  );
}
