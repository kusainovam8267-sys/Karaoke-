"use client";
import type { PlayerLike } from "./audioEngine";

/* Минимальные типы YouTube IFrame API */
interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allow: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setVolume(v: number): void;
  destroy(): void;
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: unknown) => YTPlayer; PlayerState: { ENDED: number; PLAYING: number } };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function parseYoutubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname.includes("youtu.be")) return u.pathname.slice(1, 12) || null;
    if (u.hostname.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return v.slice(0, 11);
      const m = u.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* не URL */
  }
  return null;
}

let apiPromise: Promise<void> | null = null;
function loadApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve();
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

/** Метаданные ролика (название/канал) через публичный oEmbed — без ключа API */
export async function fetchYoutubeMeta(id: string): Promise<{ title: string; author: string } | null> {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}&format=json`);
    if (!r.ok) return null;
    const j = await r.json();
    return { title: j.title ?? "", author: j.author_name ?? "" };
  } catch {
    return null;
  }
}

/**
 * Плеер YouTube через официальный IFrame API. Доступа к аудиопотоку нет,
 * поэтому вырезать вокал нельзя — работает только общая громкость.
 * Это легальный путь: звук не скачивается и не обрабатывается.
 */
export class YouTubePlayer implements PlayerLike {
  private player: YTPlayer | null = null;
  private volume = 1;
  readonly canMix = false;
  duration = 0;
  onEnded?: () => void;

  static async create(el: HTMLElement, videoId: string): Promise<YouTubePlayer> {
    await loadApi();
    const yp = new YouTubePlayer();
    await new Promise<void>((resolve) => {
      yp.player = new window.YT!.Player(el, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 0, disablekb: 1 },
        events: {
          onReady: () => {
            yp.duration = yp.player!.getDuration() || 0;
            resolve();
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === window.YT!.PlayerState.PLAYING && !yp.duration) yp.duration = yp.player!.getDuration();
            if (e.data === window.YT!.PlayerState.ENDED) yp.onEnded?.();
          },
        },
      });
    });
    return yp;
  }

  get playing() {
    return this.player?.getPlayerState() === 1;
  }
  currentTime() {
    return this.player?.getCurrentTime() ?? 0;
  }
  play() {
    this.player?.playVideo();
  }
  pause() {
    this.player?.pauseVideo();
  }
  seek(t: number) {
    this.player?.seekTo(t, true);
  }
  setMusicVolume(v: number) {
    this.volume = v;
    this.player?.setVolume(Math.round(v * 100));
  }
  setVocalVolume() {
    /* недоступно для YouTube */
  }
  destroy() {
    this.player?.destroy();
    this.player = null;
  }
}
