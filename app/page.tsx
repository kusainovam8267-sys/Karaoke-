"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ImportPanel from "@/components/ImportPanel";
import { onDataChange, storage } from "@/lib/db";
import { buildDemo } from "@/lib/demo";
import { formatTime } from "@/lib/lrc";
import { LANGUAGES } from "@/lib/settings";
import type { Track } from "@/lib/types";

const SOURCE_LABEL: Record<string, string> = {
  lrclib: "LRCLIB", whisper: "Whisper", manual: "без синхронизации", "tap-sync": "ручная синхр.", demo: "демо", none: "нет текста",
};

export default function Home() {
  const router = useRouter();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    const load = () => storage.listTracks().then(setTracks).catch(() => setTracks([]));
    void load();
    // песни, пришедшие с другого устройства, появляются без перезагрузки
    return onDataChange((src) => src === "sync" && void load());
  }, []);

  async function openDemo() {
    setDemoBusy(true);
    try {
      if (!(await storage.getTrack("demo"))) {
        const { track, audio } = await buildDemo();
        await storage.saveAudio({ id: track.id, original: audio });
        await storage.saveTrack(track);
      }
      router.push("/track/demo");
    } finally {
      setDemoBusy(false);
    }
  }

  async function remove(t: Track) {
    if (!confirm(`Удалить «${t.title}» из библиотеки? Слова в словаре останутся.`)) return;
    await storage.deleteTrack(t.id);
    setTracks((ts) => ts?.filter((x) => x.id !== t.id) ?? null);
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="hero">
        <h1>Учим языки <span className="grad">через любимые песни</span></h1>
        <p className="muted">
          Пой под минус, читай двойные субтитры, нажимай на сленг — и виртуальный носитель объяснит, что на самом деле имелось в виду.
        </p>
      </div>

      <ImportPanel />

      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>Мои треки</h2>
        <button className="btn small" onClick={openDemo} disabled={demoBusy}>
          {demoBusy ? "Генерируем…" : "▶ Попробовать демо"}
        </button>
      </div>

      {tracks === null ? (
        <div className="skeleton" />
      ) : tracks.length === 0 ? (
        <div className="card empty">
          <div className="icon">🎤</div>
          <p>Библиотека пуста. Загрузите MP3, вставьте ссылку на YouTube или откройте демо-трек.</p>
        </div>
      ) : (
        <div className="track-list">
          {tracks.map((t) => (
            <div key={t.id} className="track-item">
              <Link href={`/track/${t.id}`} className="row grow" style={{ flexWrap: "nowrap" }}>
                <div className="track-cover">{t.mode === "youtube" ? "▶" : "♪"}</div>
                <div className="grow">
                  <div className="track-title">{t.title}</div>
                  <div className="small muted row" style={{ gap: 6 }}>
                    <span>{t.artist || "—"}</span>
                    {t.duration > 0 && <span>· {formatTime(t.duration)}</span>}
                    <span className="badge">{LANGUAGES[t.language] ?? t.language}</span>
                    <span className={`badge ${t.lyricsSource === "none" ? "warn" : "accent"}`}>{SOURCE_LABEL[t.lyricsSource]}</span>
                    {t.mode === "stems" && <span className="badge pink">Demucs</span>}
                  </div>
                </div>
              </Link>
              <button className="btn icon ghost danger" title="Удалить" onClick={() => remove(t)}>🗑</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
