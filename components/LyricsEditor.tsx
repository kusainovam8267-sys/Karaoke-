"use client";
import { useEffect, useState } from "react";
import { findLyrics, getServerStatus, transcribe } from "@/lib/client";
import { storage } from "@/lib/db";
import { parseLrc, plainToLines, spreadEvenly, toLrc } from "@/lib/lrc";
import type { LyricLine, LyricsSource, Track } from "@/lib/types";

interface Props {
  track: Track;
  duration: number;
  onChange: (lines: LyricLine[], source: LyricsSource) => void;
  onStartTapSync: (texts: string[]) => void;
  onClose?: () => void;
}

/** Панель «нет текста / исправить текст»: повторный поиск, Whisper, вставка LRC/текста, ручная синхронизация */
export default function LyricsEditor({ track, duration, onChange, onStartTapSync, onClose }: Props) {
  const [artist, setArtist] = useState(track.artist);
  const [title, setTitle] = useState(track.title);
  const [text, setText] = useState(track.lines.length ? toLrc(track.lines) : "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [whisper, setWhisper] = useState(false);

  useEffect(() => {
    getServerStatus().then((s) => setWhisper(s.whisper));
  }, []);

  const hasStamps = /\[\d{1,3}:\d{1,2}/.test(text);

  async function search() {
    setBusy(true);
    setMsg("Ищем в LRCLIB…");
    try {
      const res = await findLyrics(artist, title, duration);
      if (!res) setMsg("Не найдено. Попробуйте другое написание или вставьте текст вручную.");
      else {
        setText(res.synced ? toLrc(res.lines) : res.plain || res.lines.map((l) => l.text).join("\n"));
        setMsg(res.synced ? "Найден синхронизированный текст — нажмите «Применить»." : "Найден текст без тайм-кодов — можно синхронизировать вручную.");
      }
    } catch (e) {
      setMsg(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  async function runWhisper() {
    setBusy(true);
    setMsg("Распознаём через Whisper… (до минуты)");
    try {
      const audio = await storage.getAudio(track.id);
      const src = audio?.vocals ?? audio?.original;
      if (!src) throw new Error("Нет аудио");
      const lines = await transcribe(src, track.language, duration);
      setText(toLrc(lines));
      setMsg(`Распознано ${lines.length} строк. Проверьте текст и нажмите «Применить».`);
    } catch (e) {
      setMsg(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (hasStamps) {
      const lines = parseLrc(text, duration);
      if (!lines.length) return setMsg("Не удалось разобрать LRC");
      onChange(lines, "manual");
    } else {
      const texts = plainToLines(text);
      if (!texts.length) return setMsg("Вставьте текст песни");
      onChange(spreadEvenly(texts, duration || 180, 8), "manual");
    }
  }

  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Текст песни</h3>
        {onClose && <button className="btn small ghost" onClick={onClose}>Закрыть</button>}
      </div>
      <div className="row">
        <input className="input grow" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Исполнитель" style={{ flex: 1, minWidth: 120 }} />
        <input className="input grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название" style={{ flex: 1, minWidth: 120 }} />
        <button className="btn" onClick={search} disabled={busy || !title}>🔎 LRCLIB</button>
        {whisper && track.mode !== "youtube" && <button className="btn" onClick={runWhisper} disabled={busy}>🎙 Whisper</button>}
      </div>
      <textarea
        className="textarea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"Вставьте текст песни (просто строки) или LRC:\n[00:12.30]First line\n[00:15.80]Second line"}
      />
      {msg && <p className="small muted">{msg}</p>}
      <div className="row">
        <button className="btn primary" onClick={apply} disabled={!text.trim()}>
          Применить {hasStamps ? "LRC" : "(авто-тайминг)"}
        </button>
        <button className="btn" disabled={!text.trim() || duration <= 0} onClick={() => onStartTapSync(plainToLines(text.replace(/\[[\d:.]+\]/g, "")))}>
          ⏱ Синхронизировать вручную
        </button>
      </div>
      <p className="small dim">
        Ручная синхронизация: песня играет с начала, а вы нажимаете <kbd>Пробел</kbd> или кнопку в момент начала каждой строки.
      </p>
    </div>
  );
}
