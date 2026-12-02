"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { playClip } from "@/lib/audioEngine";
import { getEntryClip } from "@/lib/sync";
import { storage } from "@/lib/db";
import { normalizeWord, tokenize } from "@/lib/lrc";
import { speak } from "@/lib/tts";
import { usePlayerClock, useTrackPlayer } from "@/lib/useTrackPlayer";
import type { DictionaryEntry, Track } from "@/lib/types";

/** Интервалы коробок Лейтнера */
const INTERVALS = [0, 1, 3, 7, 14, 30].map((d) => d * 24 * 3600 * 1000);

export default function TrainerPage() {
  const [mode, setMode] = useState<"cards" | "gaps">("cards");
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Тренажёр</h1>
        <div className="tabs">
          <button className={`tab ${mode === "cards" ? "active" : ""}`} onClick={() => setMode("cards")}>Карточки</button>
          <button className={`tab ${mode === "gaps" ? "active" : ""}`} onClick={() => setMode("gaps")}>Заполни пропуск</button>
        </div>
      </div>
      {mode === "cards" ? <Cards /> : <GapsPicker />}
    </div>
  );
}

/* ================= Карточки (интервальное повторение) ================= */

function Cards() {
  const [queue, setQueue] = useState<DictionaryEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [done, setDone] = useState(0);

  useEffect(() => {
    storage.listDictionary().then((all) => {
      const now = Date.now();
      let q = all.filter((e) => e.nextReview <= now);
      if (!q.length) q = all; // всё повторено — даём потренироваться на всём
      q = q.sort(() => Math.random() - 0.5).slice(0, 20);
      setQueue(q);
      setTotal(q.length);
    });
  }, []);

  if (queue === null) return <div className="skeleton" />;
  if (total === 0)
    return (
      <div className="card empty">
        <div className="icon">🎯</div>
        <p>Словарь пуст. Сохраните пару фраз из песен — и они появятся здесь.</p>
        <Link className="btn" href="/">К песням</Link>
      </div>
    );
  const e = queue[0];
  if (!e)
    return (
      <div className="card empty">
        <div className="icon">🎉</div>
        <p>Готово! Повторено {done} из {total}.</p>
        <button className="btn" onClick={() => location.reload()}>Ещё раз</button>
      </div>
    );

  const answer = async (remember: boolean) => {
    const box = remember ? Math.min(5, e.box + 1) : 0;
    const next: DictionaryEntry = {
      ...e,
      box,
      reviews: e.reviews + 1,
      nextReview: Date.now() + (remember ? INTERVALS[box] : 10 * 60 * 1000),
    };
    await storage.saveEntry(next);
    setReveal(false);
    setDone((d) => d + 1);
    setQueue((q) => (q ? (remember ? q.slice(1) : [...q.slice(1), next]) : q));
  };

  return (
    <div className="stack">
      <div className="progress"><div style={{ width: `${(done / Math.max(1, total)) * 100}%` }} /></div>
      <div className="card flash">
        <div className="small muted">{e.trackTitle}</div>
        <div className="big">{e.phrase}</div>
        <div className="small muted">«{e.contextLine}»</div>
        <div className="row" style={{ justifyContent: "center" }}>
          {(e.clip || e.clipPath) && (
            <button className="btn small" onClick={async () => { const c = await getEntryClip(e).catch(() => null); if (c) playClip(c); }}>🎵 Из песни</button>
          )}
          <button className="btn small" onClick={() => speak(e.phrase, e.language, 0.7)}>🔊 Озвучить</button>
        </div>
        {reveal ? (
          <>
            <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#c9b8ff" }}>{e.translation}</div>
            {e.analysis?.contextMeaning && <p className="small">{e.analysis.contextMeaning}</p>}
            <div className="row" style={{ justifyContent: "center" }}>
              <button className="btn danger" onClick={() => answer(false)}>😕 Не помню</button>
              <button className="btn primary" onClick={() => answer(true)}>😎 Помню</button>
            </div>
          </>
        ) : (
          <div className="row" style={{ justifyContent: "center" }}>
            <button className="btn primary" onClick={() => setReveal(true)}>Показать перевод</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= Заполни пропуск ================= */

function GapsPicker() {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [chosen, setChosen] = useState<Track | null>(null);
  useEffect(() => {
    storage.listTracks().then((ts) => setTracks(ts.filter((t) => t.lines.length >= 2)));
  }, []);
  if (chosen) return <GapsGame track={chosen} onExit={() => setChosen(null)} />;
  if (!tracks) return <div className="skeleton" />;
  if (!tracks.length)
    return (
      <div className="card empty">
        <div className="icon">🎧</div>
        <p>Нужна песня с синхронизированным текстом. Добавьте трек или откройте демо.</p>
        <Link className="btn" href="/">К песням</Link>
      </div>
    );
  return (
    <div className="stack">
      <p className="muted">Выберите песню: система спрячет ~15% слов, а вы впишете их на слух.</p>
      {tracks.map((t) => (
        <button key={t.id} className="track-item" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setChosen(t)}>
          <div className="track-cover">♪</div>
          <div className="grow">
            <div className="track-title">{t.title}</div>
            <div className="small muted">{t.artist} · {t.lines.length} строк</div>
          </div>
        </button>
      ))}
    </div>
  );
}

function pickHidden(words: string[], seed: number): Set<number> {
  const candidates = words.map((w, i) => ({ w, i })).filter(({ w }) => normalizeWord(w).length >= 3);
  const count = words.length < 3 ? (candidates.length ? 1 : 0) : Math.max(1, Math.round(words.length * 0.15));
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const shuffled = candidates.sort(() => rnd() - 0.5);
  return new Set(shuffled.slice(0, count).map((c) => c.i));
}

function GapsGame({ track, onExit }: { track: Track; onExit: () => void }) {
  const ytRef = useRef<HTMLDivElement>(null);
  const { player, loading } = useTrackPlayer(track, ytRef);
  const [li, setLi] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const stopAt = useRef<number | null>(null);
  const seed = useMemo(() => Math.floor(Math.random() * 10000), []);

  usePlayerClock(player, (t) => {
    if (stopAt.current != null && t >= stopAt.current) {
      stopAt.current = null;
      player?.pause();
    }
  });

  useEffect(() => {
    player?.setMusicVolume(0.8);
    player?.setVocalVolume(1.2);
  }, [player]);

  const line = track.lines[li];
  const tokens = useMemo(() => tokenize(line?.text ?? ""), [line]);
  const wordIdx = tokens.map((t, i) => (t.isWord ? i : -1)).filter((i) => i >= 0);
  const hidden = useMemo(() => {
    const set = pickHidden(wordIdx.map((i) => tokens[i].word), seed + li);
    return new Set([...set].map((k) => wordIdx[k]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokens, seed, li]);

  const playLine = () => {
    if (!player || !line) return;
    const off = track.lyricsOffset ?? 0;
    player.seek(Math.max(0, line.time + off - 0.15));
    stopAt.current = line.end + off + 0.1;
    void player.play();
  };

  // проигрываем строку автоматически при переходе
  useEffect(() => {
    if (player && !loading) playLine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [li, player, loading]);

  const check = () => {
    let right = 0;
    hidden.forEach((i) => {
      if (normalizeWord(answers[i] ?? "") === normalizeWord(tokens[i].word)) right++;
    });
    setScore((s) => ({ right: s.right + right, total: s.total + hidden.size }));
    setChecked(true);
  };

  const next = () => {
    setAnswers({});
    setChecked(false);
    setLi((i) => i + 1);
  };

  if (!line)
    return (
      <div className="card empty">
        <div className="icon">🏁</div>
        <p>Песня пройдена! Верно: {score.right} из {score.total} ({score.total ? Math.round((score.right / score.total) * 100) : 0}%).</p>
        <button className="btn" onClick={onExit}>Выбрать другую</button>
      </div>
    );

  return (
    <div className="stack">
      {track.mode === "youtube" && <div className="yt-box" ref={ytRef} style={{ maxHeight: 180 }} />}
      <div className="row" style={{ justifyContent: "space-between" }}>
        <button className="btn small ghost" onClick={onExit}>← {track.title}</button>
        <span className="small muted">Строка {li + 1}/{track.lines.length} · верно {score.right}/{score.total}</span>
      </div>
      <div className="progress"><div style={{ width: `${(li / track.lines.length) * 100}%` }} /></div>
      <div className="card stack" style={{ textAlign: "center", padding: 24 }}>
        <div className="gap-line">
          {tokens.map((t, i) => {
            if (!hidden.has(i)) return <span key={i}>{t.word}</span>;
            const ok = normalizeWord(answers[i] ?? "") === normalizeWord(t.word);
            return (
              <span key={i} style={{ display: "inline-flex", flexDirection: "column", verticalAlign: "bottom" }}>
                <input
                  className={`gap-input ${checked ? (ok ? "right" : "wrong") : ""}`}
                  style={{ width: `${Math.max(3, t.word.length + 1, (answers[i] ?? "").length + 1)}ch` }}
                  value={answers[i] ?? ""}
                  disabled={checked}
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => setAnswers((a) => ({ ...a, [i]: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && (checked ? next() : check())}
                />
                {checked && !ok && <span className="small ok" style={{ lineHeight: 1.2 }}>{t.word}</span>}
              </span>
            );
          })}
        </div>
        {checked && line.translation && <div className="small muted">{line.translation}</div>}
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn" onClick={playLine} disabled={!player}>{loading ? "Загрузка…" : "▶ Ещё раз"}</button>
          {hidden.size === 0 ? (
            <button className="btn primary" onClick={next}>Дальше →</button>
          ) : checked ? (
            <button className="btn primary" onClick={next}>Дальше →</button>
          ) : (
            <button className="btn primary" onClick={check}>Проверить</button>
          )}
        </div>
      </div>
    </div>
  );
}
