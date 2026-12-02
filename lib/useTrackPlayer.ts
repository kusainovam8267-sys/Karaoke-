"use client";
import { useEffect, useRef, useState } from "react";
import { decodeBlob, KaraokeEngine, type PlayerLike } from "./audioEngine";
import { storage } from "./db";
import { fetchCloudAudio } from "./sync";
import { YouTubePlayer } from "./youtube";
import type { Track } from "./types";

export interface TrackPlayerState {
  player: PlayerLike | null;
  /** Буфер исходного микса — для вырезания аудио-отрывков в словарь */
  clipSource: AudioBuffer | null;
  loading: boolean;
  error: string | null;
  isMono: boolean;
  /** Что сейчас происходит при загрузке (например, скачивание из облака) */
  message?: string;
}

/** Создаёт плеер для трека: Web Audio движок для файлов или YouTube-плеер для ссылок */
export function useTrackPlayer(track: Track | null | undefined, ytContainer: React.RefObject<HTMLDivElement | null>) {
  const [state, setState] = useState<TrackPlayerState>({ player: null, clipSource: null, loading: true, error: null, isMono: false });
  const playerRef = useRef<PlayerLike | null>(null);
  const trackId = track?.id;
  const mode = track?.mode;
  const ytId = track?.youtubeId;

  useEffect(() => {
    if (!trackId) return;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    (async () => {
      try {
        if (mode === "youtube") {
          if (!ytContainer.current || !ytId) throw new Error("Нет контейнера для YouTube");
          const holder = document.createElement("div");
          ytContainer.current.innerHTML = "";
          ytContainer.current.appendChild(holder);
          const p = await YouTubePlayer.create(holder, ytId);
          if (cancelled) return p.destroy();
          playerRef.current = p;
          setState({ player: p, clipSource: null, loading: false, error: null, isMono: false });
          return;
        }
        let audio = await storage.getAudio(trackId);
        if (!audio?.original && !audio?.instrumental) {
          // песня добавлена на другом устройстве — скачиваем аудио из облака один раз
          const t = await storage.getTrack(trackId);
          if (t?.cloudAudio) {
            setState((s) => ({ ...s, loading: true, error: null, message: "Скачиваем аудио из облака…" }));
            audio = (await fetchCloudAudio(t)) ?? undefined;
          }
        }
        if (!audio) throw new Error("Аудио этой песни нет на этом устройстве. Оно появится после синхронизации с устройством, где песню добавили.");
        const [mix, instrumental, vocals] = await Promise.all([
          audio.original ? decodeBlob(audio.original) : Promise.resolve(undefined),
          mode === "stems" && audio.instrumental ? decodeBlob(audio.instrumental) : Promise.resolve(undefined),
          mode === "stems" && audio.vocals ? decodeBlob(audio.vocals) : Promise.resolve(undefined),
        ]);
        if (cancelled) return;
        if (!mix && !instrumental) throw new Error("Не удалось декодировать аудио");
        const engine = new KaraokeEngine({ mix, instrumental, vocals });
        playerRef.current = engine;
        setState({ player: engine, clipSource: mix ?? instrumental ?? null, loading: false, error: null, isMono: engine.isMono });
      } catch (e) {
        if (!cancelled) setState({ player: null, clipSource: null, loading: false, error: e instanceof Error ? e.message : String(e), isMono: false });
      }
    })();
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [trackId, mode, ytId, ytContainer]);

  return state;
}

/** Текущее время плеера с обновлением на каждом кадре */
export function usePlayerClock(player: PlayerLike | null, onTick?: (t: number) => void) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const tickRef = useRef(onTick);
  tickRef.current = onTick;
  useEffect(() => {
    if (!player) return;
    let raf = 0;
    const loop = () => {
      const t = player.currentTime();
      setTime(t);
      setPlaying(player.playing);
      tickRef.current?.(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [player]);
  return { time, playing };
}
