"use client";
import { aiHeaders, loadSettings } from "./settings";
import { offlineAnalysis } from "./slang";
import { parseLrc, plainToLines, spreadEvenly, withEnds } from "./lrc";
import type { LyricLine, PhraseAnalysis, ServerStatus, Track } from "./types";

let statusCache: Promise<ServerStatus> | null = null;
export function getServerStatus(): Promise<ServerStatus> {
  if (!statusCache) {
    statusCache = fetch("/api/status")
      .then((r) => r.json())
      .catch(() => ({ llm: false, whisper: false, separation: false }));
  }
  return statusCache;
}

export async function aiAvailable(): Promise<boolean> {
  return !!loadSettings().openrouterKey || (await getServerStatus()).llm;
}

/** "Artist - Title (Official Video).mp3" → { artist, title } */
export function guessMeta(name: string): { artist: string; title: string } {
  const base = name
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s*[([](official|lyrics?|audio|video|hd|hq|music video|visualizer|mv)[^)\]]*[)\]]/gi, "")
    .replace(/^\d{1,3}[\s.-]+/, "")
    .trim();
  const m = base.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: "", title: base };
}

export interface LyricsResult {
  lines: LyricLine[];
  synced: boolean;
  plain?: string;
}

export async function findLyrics(artist: string, title: string, duration: number): Promise<LyricsResult | null> {
  const q = new URLSearchParams({ artist, title, duration: String(Math.round(duration || 0)) });
  const r = await fetch(`/api/lyrics?${q}`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Ошибка поиска текста");
  const j = await r.json();
  if (!j.found) return null;
  if (j.lrc) return { lines: parseLrc(j.lrc, duration), synced: true };
  const texts = plainToLines(j.plain || "");
  return { lines: spreadEvenly(texts, duration || 180, 8), synced: false, plain: j.plain };
}

export async function transcribe(blob: Blob, language: string, duration: number): Promise<LyricLine[]> {
  const fd = new FormData();
  fd.append("file", blob, "audio" + (blob.type.includes("wav") ? ".wav" : ".mp3"));
  fd.append("language", language);
  const r = await fetch("/api/transcribe", { method: "POST", body: fd });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Ошибка Whisper");
  return withEnds(j.lines as { time: number; text: string }[], duration);
}

/** Перевод строк; при лимите бесплатной модели (429) сами ждём и повторяем */
export async function translateLines(track: Track, to: string, onWait?: (sec: number) => void): Promise<string[]> {
  const delays = [10, 25, 45];
  for (let attempt = 0; ; attempt++) {
    const r = await fetch("/api/translate", {
      method: "POST",
      headers: aiHeaders(),
      body: JSON.stringify({ lines: track.lines.map((l) => l.text), from: track.language, to, title: track.title, artist: track.artist }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j.translations as string[];
    if (r.status === 429 && attempt < delays.length) {
      onWait?.(delays[attempt]);
      await new Promise((res) => setTimeout(res, delays[attempt] * 1000));
      continue;
    }
    throw new Error(j.error || "Ошибка перевода");
  }
}

export async function explainPhrase(args: {
  phrase: string;
  line: string;
  context: string[];
  track: Pick<Track, "title" | "artist" | "language">;
  to: string;
}): Promise<PhraseAnalysis> {
  if (!(await aiAvailable())) return offlineAnalysis(args.phrase, args.line);
  try {
    const r = await fetch("/api/explain", {
      method: "POST",
      headers: aiHeaders(),
      body: JSON.stringify({
        phrase: args.phrase,
        line: args.line,
        context: args.context,
        title: args.track.title,
        artist: args.track.artist,
        from: args.track.language,
        to: args.to,
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "Ошибка AI");
    return j as PhraseAnalysis;
  } catch (e) {
    const fallback = offlineAnalysis(args.phrase, args.line);
    fallback.contextMeaning = `AI недоступен (${e instanceof Error ? e.message : e}). ${fallback.contextMeaning}`;
    return fallback;
  }
}

/** Demucs на Replicate: запуск + опрос до готовности, затем скачивание стемов */
export async function separateStems(
  file: Blob,
  onProgress: (msg: string) => void,
): Promise<{ instrumental: Blob; vocals: Blob }> {
  const fd = new FormData();
  fd.append("file", file, (file as File).name || "track.mp3");
  onProgress("Загружаем трек в облако…");
  const r = await fetch("/api/separate", { method: "POST", body: fd });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Ошибка запуска разделения");
  const started = Date.now();
  for (;;) {
    await new Promise((res) => setTimeout(res, 3000));
    const s = await (await fetch(`/api/separate/${j.id}`)).json();
    onProgress(`Нейросеть отделяет вокал… ${Math.round((Date.now() - started) / 1000)} с`);
    if (s.status === "succeeded") {
      if (!s.stems?.vocals || !s.stems?.instrumental) throw new Error("Не удалось распознать стемы в ответе модели");
      onProgress("Скачиваем дорожки…");
      const get = async (u: string) => {
        const resp = await fetch(`/api/stem?url=${encodeURIComponent(u)}`);
        if (!resp.ok) throw new Error("Не удалось скачать стем");
        return resp.blob();
      };
      const [instrumental, vocals] = await Promise.all([get(s.stems.instrumental), get(s.stems.vocals)]);
      return { instrumental, vocals };
    }
    if (s.status === "failed" || s.status === "canceled" || s.error) throw new Error(s.error || "Разделение не удалось");
    if (Date.now() - started > 10 * 60 * 1000) throw new Error("Превышено время ожидания");
  }
}
