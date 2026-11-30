"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import KaraokePlayer from "@/components/KaraokePlayer";
import { storage } from "@/lib/db";
import { buildDemo } from "@/lib/demo";
import type { Track } from "@/lib/types";

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [track, setTrack] = useState<Track | null | undefined>(undefined);

  useEffect(() => {
    (async () => {
      let t = await storage.getTrack(id);
      if (!t && id === "demo") {
        const demo = await buildDemo();
        await storage.saveAudio({ id: "demo", original: demo.audio });
        await storage.saveTrack(demo.track);
        t = demo.track;
      }
      setTrack(t ?? null);
    })();
  }, [id]);

  if (track === undefined) return <div className="skeleton" />;
  if (track === null)
    return (
      <div className="card empty">
        <div className="icon">🤷</div>
        <p>Трек не найден в этом браузере.</p>
        <Link className="btn" href="/">К библиотеке</Link>
      </div>
    );
  return <KaraokePlayer initialTrack={track} />;
}
