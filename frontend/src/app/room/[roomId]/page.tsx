import { Suspense } from "react";
import { RoomClient } from "./room-client";

// The room UI reads the room id from the URL (useParams). Next.js 16 needs a
// <Suspense> boundary around such components so it can prerender a fallback
// shell and fill in the URL-dependent part at request time.
export default function RoomPage() {
  return (
    <Suspense fallback={<main className="flex flex-1 items-center justify-center text-zinc-500">Loading room…</main>}>
      <RoomClient />
    </Suspense>
  );
}
