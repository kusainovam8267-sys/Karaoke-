"use client";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AnalysisCard, { type AnalysisRequest } from "./AnalysisCard";
import LyricsEditor from "./LyricsEditor";
import TranslationEditor from "./TranslationEditor";
import { extractClip } from "@/lib/audioEngine";
import { aiAvailable, translateLines } from "@/lib/client";
import { storage } from "@/lib/db";
import { uid } from "@/lib/id";
import { findLineIndex, formatTime, tokenize, withEnds } from "@/lib/lrc";
import { useSettings } from "@/lib/settings";
import { usePlayerClock, useTrackPlayer } from "@/lib/useTrackPlayer";
import type { DictionaryEntry, LyricLine, LyricsSource, PhraseAnalysis, Track } from "@/lib/types";

const PRESETS = [
  { label: "🎤 Караоке", music: 1, vocal: 0 },
  { label: "🎶 С подпевкой", music: 1, vocal: 0.35 },
  { label: "🎧 Оригинал", music: 1, vocal: 1 },
  { label: "🗣 Только вокал", music: 0.1, vocal: 1 },
];

export default function KaraokePlayer({ initialTrack }: { initialTrack: Track }) {
  const [track, setTrack] = useState<Track>(initialTrack);
  const [settings, setSettings] = useSettings();
  const ytRef = useRef<HTMLDivElement>(null);
  const { player, clipSource, loading, error, isMono, message: loadMsg } = useTrackPlayer(track, ytRef);

  const [music, setMusic] = useState(1);
  const [vocal, setVocal] = useState(0);
  const [loopIdx, setLoopIdx] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisRequest | null>(null);
  const [selection, setSelection] = useState<string>("");
  const [savedPhrases, setSavedPhrases] = useState<Set<string>>(new Set());
  const [translating, setTranslating] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editingTr, setEditingTr] = useState(false);
  const [tapSync, setTapSync] = useState<{ texts: string[]; times: number[] } | null>(null);
  const [peekTr, setPeekTr] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [calibrating, setCalibrating] = useState(false);
  const offset = track.lyricsOffset ?? 0;
  // тайм-коды с учётом сдвига синхронизации — дальше везде используются только они
  const lines = useMemo(
    () => (offset ? track.lines.map((l) => ({ ...l, time: Math.max(0, l.time + offset), end: Math.max(0.3, l.end + offset) })) : track.lines),
    [track.lines, offset],
  );
  const userScrollUntil = useRef(0);

  const setOffset = useCallback(
    (v: number) => {
      const rounded = Math.round(v * 10) / 10;
      setTrack((t) => {
        const next = { ...t, lyricsOffset: rounded };
        storage.saveTrack(next).catch(() => {});
        return next;
      });
    },
    [],
  );

  const loopRef = useRef(loopIdx);
  loopRef.current = loopIdx;

  // Цикл строки: при выходе за конец строки возвращаемся к её началу
  const onTick = useCallback(
    (t: number) => {
      const li = loopRef.current;
      if (li == null || !player || !player.playing) return;
      const l = lines[li];
      if (l && t >= l.end - 0.03) player.seek(l.time);
    },
    [player, lines],
  );
  const { time, playing } = usePlayerClock(player, onTick);
  const duration = player?.duration || track.duration;
  const idx = tapSync ? -1 : findLineIndex(lines, time);
  // во время проигрыша (после конца строки) строку не подсвечиваем
  const cur = idx >= 0 && time <= lines[idx].end + 0.6 ? lines[idx] : null;
  const upcoming = lines[idx + 1];

  // громкость
  useEffect(() => {
    player?.setMusicVolume(music);
  }, [player, music]);
  useEffect(() => {
    player?.setVocalVolume(vocal);
  }, [player, vocal]);

  // сохранение даты прослушивания
  useEffect(() => {
    storage.saveTrack({ ...initialTrack, lastPlayedAt: Date.now() }).catch(() => {});
  }, [initialTrack]);

  // уже сохранённые фразы этого трека
  useEffect(() => {
    storage.listDictionary().then((all) =>
      setSavedPhrases(new Set(all.filter((e) => e.trackId === track.id).map((e) => e.phrase.toLowerCase()))),
    );
  }, [track.id]);

  // длительность YouTube становится известна только после загрузки плеера
  useEffect(() => {
    if (player && track.mode === "youtube" && player.duration && Math.abs(player.duration - track.duration) > 1) {
      const next = { ...track, duration: player.duration, lines: withEnds(track.lines, player.duration) };
      setTrack(next);
      storage.saveTrack(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, player?.duration]);

  // автоматический литературный перевод строк
  const translate = useCallback(
    async (force = false) => {
      if (!track.lines.length) return;
      // свой перевод пользователя не перезаписываем; пустые строки он дозаполняет кнопкой в редакторе
      if (track.manualTranslation && !force) return;
      const needs = force || track.translatedTo !== settings.nativeLang || track.lines.some((l) => !l.translation);
      if (!needs || track.language === settings.nativeLang) return;
      if (!(await aiAvailable())) {
        setTranslating("Перевода строк нет: подключите AI в настройках или вставьте свой перевод (кнопка «🌐 Перевод»).");
        return;
      }
      setTranslating("Переводим строки…");
      try {
        const tr = await translateLines(track, settings.nativeLang, (sec) => setTranslating(`Бесплатная модель занята — пробуем снова через ${sec} с…`));
        const next: Track = {
          ...track,
          translatedTo: settings.nativeLang,
          manualTranslation: false,
          lines: track.lines.map((l, i) => ({ ...l, translation: tr[i] || l.translation })),
        };
        setTrack(next);
        await storage.saveTrack(next);
        setTranslating(null);
      } catch (e) {
        setTranslating(`Не удалось перевести: ${e instanceof Error ? e.message : e}`);
      }
    },
    [track, settings.nativeLang],
  );
  const translatedKey = `${track.id}:${track.lines.length}:${settings.nativeLang}`;
  useEffect(() => {
    void translate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [translatedKey]);

  // автопрокрутка списка строк к текущей (пауза на 5 с, если пользователь сам листает список)
  useEffect(() => {
    if (Date.now() < userScrollUntil.current) return;
    const box = listRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-idx="${idx}"]`);
    if (!box || !el) return;
    // позиция строки внутри контейнера (offsetTop считался от страницы — список «уезжал» вперёд)
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: top - box.clientHeight / 2 + el.clientHeight / 2 });
  }, [idx]);

  // выделение текста на сцене → кнопка «Разобрать выделенное»
  useEffect(() => {
    const on = () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? "";
      if (text && stageRef.current && sel?.anchorNode && stageRef.current.contains(sel.anchorNode)) setSelection(text.slice(0, 120));
      else setSelection("");
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  const togglePlay = useCallback(async () => {
    if (!player) return;
    if (player.playing) player.pause();
    else await player.play();
  }, [player]);

  const seekLine = useCallback(
    (i: number) => {
      if (!player || !lines[i]) return;
      player.seek(lines[i].time);
      if (!player.playing) void player.play();
    },
    [player, lines],
  );

  const openAnalysis = useCallback(
    (phrase: string, lineIdx: number) => {
      player?.pause();
      window.getSelection()?.removeAllRanges();
      setSelection("");
      setAnalysis({ phrase: phrase.trim(), lineIdx });
    },
    [player],
  );

  const tapNext = useCallback(() => {
    if (!tapSync || !player) return;
    const times = [...tapSync.times, player.currentTime()];
    if (times.length >= tapSync.texts.length) {
      const newLines = withEnds(tapSync.texts.map((text, i) => ({ text, time: times[i] })), duration);
      void applyLines(newLines, "tap-sync");
      setTapSync(null);
    } else setTapSync({ ...tapSync, times });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapSync, player, duration]);

  // горячие клавиши
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || analysis) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (tapSync) tapNext();
        else void togglePlay();
      } else if (e.key === "l" || e.key === "д") setLoopIdx((l) => (l == null && idx >= 0 ? idx : null));
      else if (e.key === "t" || e.key === "е") setSettings({ showTranslation: !settings.showTranslation });
      else if (e.key === "[" || e.key === "х") setOffset(offset - 0.2);
      else if (e.key === "]" || e.key === "ъ") setOffset(offset + 0.2);
      else if (e.key === "ArrowLeft") player?.seek(Math.max(0, (player?.currentTime() ?? 0) - 5));
      else if (e.key === "ArrowRight") player?.seek((player?.currentTime() ?? 0) + 5);
      else if (e.key === "ArrowUp" && idx > 0) seekLine(idx - 1);
      else if (e.key === "ArrowDown" && idx < lines.length - 1) seekLine(idx + 1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [togglePlay, tapSync, tapNext, idx, analysis, player, settings.showTranslation, setSettings, seekLine, lines.length, offset, setOffset]);

  /** Калибровка: пользователь нажимает строку, которую сейчас поют → сдвигаем весь текст */
  const calibrateTo = useCallback(
    (i: number) => {
      if (!player) return;
      const raw = track.lines[i];
      if (raw) setOffset(player.currentTime() - raw.time);
      setCalibrating(false);
    },
    [player, track.lines, setOffset],
  );

  async function applyLines(newLines: LyricLine[], source: LyricsSource) {
    // новые тайм-коды уже привязаны к аудио — сдвиг сбрасываем
    const next: Track = { ...track, lines: newLines, lyricsSource: source, translatedTo: undefined, manualTranslation: false, lyricsOffset: 0 };
    setTrack(next);
    setLoopIdx(null);
    setEditing(false);
    await storage.saveTrack(next);
  }

  async function saveToDictionary(a: PhraseAnalysis) {
    if (!analysis) return;
    const line = lines[analysis.lineIdx];
    let clip: Blob | undefined;
    if (clipSource && line) {
      try {
        clip = await extractClip(clipSource, line.time, line.end);
      } catch {
        /* без аудио-отрывка */
      }
    }
    const entry: DictionaryEntry = {
      id: uid(),
      phrase: analysis.phrase,
      translation: a.translation,
      contextLine: line?.text ?? "",
      contextTranslation: line?.translation,
      trackId: track.id,
      trackTitle: track.title,
      trackArtist: track.artist,
      start: line?.time,
      end: line?.end,
      analysis: a,
      clip,
      language: track.language,
      createdAt: Date.now(),
      box: 0,
      nextReview: Date.now(),
      reviews: 0,
    };
    await storage.saveEntry(entry);
    setSavedPhrases((s) => new Set(s).add(analysis.phrase.toLowerCase()));
  }

  const startTapSync = (texts: string[]) => {
    if (!player || !texts.length) return;
    setEditing(false);
    setLoopIdx(null);
    setTapSync({ texts, times: [] });
    player.seek(0);
    void player.play();
  };

  const showTr = settings.showTranslation || peekTr;
  const curTokens = useMemo(() => (cur ? tokenize(cur.text) : []), [cur]);
  const progressInLine = cur ? Math.min(1, Math.max(0, (time - cur.time) / Math.max(0.5, cur.end - cur.time))) : 0;
  const wordCount = curTokens.filter((t) => t.isWord).length;
  const sungWords = Math.floor(progressInLine * wordCount * 1.05);

  return (
    <div className="player">
      <div className="player-head">
        <Link href="/" className="btn icon ghost" aria-label="Назад">←</Link>
        <div className="grow">
          <h1>{track.title}</h1>
          <div className="small muted">{track.artist || "—"}</div>
        </div>
        <button className="btn small" onClick={() => { setEditingTr(false); setEditing((e) => !e); }}>✎ Текст</button>
        {lines.length > 0 && (
          <button className={`btn small ${editingTr ? "on" : ""}`} onClick={() => { setEditing(false); setEditingTr((e) => !e); }}>🌐 Перевод</button>
        )}
      </div>

      {track.mode === "youtube" && <div className="yt-box" ref={ytRef} />}

      {error && <div className="card err">Ошибка плеера: {error}</div>}
      {loading && loadMsg && <div className="card small muted">☁️ {loadMsg}</div>}

      {/* ---------- сцена: двойные субтитры ---------- */}
      {tapSync ? (
        <div className="stage">
          <div className="hint">Ручная синхронизация · строка {tapSync.times.length + 1} из {tapSync.texts.length}</div>
          <div className="prev">{tapSync.texts[tapSync.times.length - 1] ?? ""}</div>
          <div className="current">{tapSync.texts[tapSync.times.length]}</div>
          <div className="next">{tapSync.texts[tapSync.times.length + 1] ?? ""}</div>
          <div className="stage-actions">
            <button className="btn pink" onClick={tapNext}>⏱ Строка началась (Пробел)</button>
            <button className="btn ghost" onClick={() => { setTapSync(null); player?.pause(); }}>Отмена</button>
          </div>
        </div>
      ) : lines.length > 0 ? (
        <div className="stage" ref={stageRef}>
          <div className="hint">Нажмите на слово или выделите фразу — будет разбор</div>
          <div className="prev">{cur ? (idx > 0 ? lines[idx - 1].text : "") : (lines[idx]?.text ?? "")}</div>
          <div className="current" data-testid="current-line">
            {cur
              ? (() => {
                  let wi = 0;
                  return curTokens.map((tk, i) => {
                    if (!tk.isWord) return <span key={i}>{tk.word}</span>;
                    const sung = wi++ < sungWords;
                    return (
                      <span
                        key={i}
                        className={`w ${sung ? "sung" : ""}`}
                        onClick={() => {
                          if (window.getSelection()?.toString().trim()) return;
                          openAnalysis(tk.word, idx);
                        }}
                      >
                        {tk.word}
                      </span>
                    );
                  });
                })()
              : <span className="dim">{upcoming ? `♪ ${formatTime(upcoming.time - time)}` : "♪"}</span>}
          </div>
          <div
            className={`tr ${showTr ? "" : "hidden"}`}
            onClick={() => !settings.showTranslation && setPeekTr((p) => !p)}
            title={showTr ? "" : "Нажмите, чтобы подсмотреть"}
          >
            {cur ? cur.translation || (translating ? "…" : "") : ""}
          </div>
          <div className="next">{(cur ? lines[idx + 1] : upcoming)?.text ?? ""}</div>
          <div className="stage-actions">
            <button
              className={`btn small ${loopIdx != null ? "on" : ""}`}
              disabled={idx < 0 && loopIdx == null}
              onClick={() => setLoopIdx((l) => (l == null ? idx : null))}
              title="Зациклить строку (L)"
            >
              🔁 {loopIdx != null ? `Цикл: строка ${loopIdx + 1}` : "Зациклить строку"}
            </button>
            <button className={`btn small ${settings.showTranslation ? "on" : ""}`} onClick={() => { setPeekTr(false); setSettings({ showTranslation: !settings.showTranslation }); }} title="Перевод (T)">
              🌐 {settings.showTranslation ? "Скрыть перевод" : "Показать перевод"}
            </button>
            <button className="btn small" disabled={!cur} onClick={() => cur && openAnalysis(cur.text, idx)}>🔍 Разобрать строку</button>
          </div>
          {selection && (
            <button className="btn pink sel-pop" onMouseDown={(e) => e.preventDefault()} onClick={() => openAnalysis(selection, Math.max(0, idx))}>
              🔍 Разобрать «{selection.length > 30 ? selection.slice(0, 30) + "…" : selection}»
            </button>
          )}
        </div>
      ) : null}

      {/* ---------- транспорт ---------- */}
      <div className="card" style={{ padding: 14 }}>
        <div className="transport">
          <button className="btn primary play-btn" onClick={togglePlay} disabled={!player || loading} aria-label={playing ? "Пауза" : "Играть"} data-testid="play">
            {loading ? "…" : playing ? "❚❚" : "▶"}
          </button>
          <div className="seek">
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(time, duration || 0)}
              onChange={(e) => player?.seek(parseFloat(e.target.value))}
              aria-label="Позиция"
            />
            <div className="times">
              <span>{formatTime(time)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>
        </div>

        {/* ---------- микшер ---------- */}
        {player && !player.canMix ? (
          <p className="small muted" style={{ marginTop: 10 }}>
            YouTube-режим: микшер вокала недоступен. Чтобы петь под минус, загрузите аудиофайл этой песни.
          </p>
        ) : (
          <div className="stack" style={{ marginTop: 12, gap: 8 }}>
            <div className="mixer">
              <label className="knob">
                <span className="knob-label"><span>🎸 Музыка (минус)</span><span>{Math.round(music * 100)}%</span></span>
                <input type="range" min={0} max={1.5} step={0.01} value={music} onChange={(e) => setMusic(parseFloat(e.target.value))} aria-label="Громкость музыки" />
              </label>
              <label className="knob">
                <span className="knob-label"><span>🎤 Вокал артиста</span><span>{isMono ? "моно" : `${Math.round(vocal * 100)}%`}</span></span>
                <input type="range" min={0} max={1.5} step={0.01} value={vocal} disabled={isMono} onChange={(e) => setVocal(parseFloat(e.target.value))} aria-label="Громкость вокала" />
              </label>
            </div>
            <div className="presets">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  className={`btn small ${music === p.music && vocal === p.vocal ? "on" : ""}`}
                  disabled={isMono}
                  onClick={() => { setMusic(p.music); setVocal(p.vocal); }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {track.mode === "center" && !isMono && (
              <p className="small dim">
                Вокал подавляется в браузере (вычитание центра стерео). Для студийного качества включите Demucs (REPLICATE_API_TOKEN).
              </p>
            )}
            {isMono && <p className="small warn">Моно-файл: вокал отделить нельзя.</p>}
          </div>
        )}
      </div>

      {/* ---------- синхронизация текста ---------- */}
      {lines.length > 0 && !tapSync && (
        <div className="card stack" style={{ padding: 14, gap: 8 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <b>⏱ Синхронизация текста</b>
            <span className="small muted">
              {offset === 0 ? "без сдвига" : `текст ${offset > 0 ? "позже" : "раньше"} на ${Math.abs(offset).toFixed(1)} с`}
            </span>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className={`btn small ${calibrating ? "on" : ""}`} disabled={!player} onClick={() => setCalibrating((c) => !c)}>
              {calibrating ? "Отмена" : "🎯 Подогнать по строке"}
            </button>
            <button className="btn small" onClick={() => setOffset(offset - 1)} title="Текст раньше на 1 с">−1 с</button>
            <button className="btn small" onClick={() => setOffset(offset - 0.2)} title="Текст раньше на 0,2 с ([)">−0.2</button>
            <button className="btn small" onClick={() => setOffset(offset + 0.2)} title="Текст позже на 0,2 с (])">+0.2</button>
            <button className="btn small" onClick={() => setOffset(offset + 1)} title="Текст позже на 1 с">+1 с</button>
            {offset !== 0 && <button className="btn small ghost" onClick={() => setOffset(0)}>Сброс</button>}
          </div>
          <p className="small dim" style={{ margin: 0 }}>
            {calibrating
              ? "Включите песню и нажмите в списке ниже на строку в тот момент, когда её начинают петь."
              : "Текст бежит впереди песни — нажмите «+», отстаёт — «−». Или «Подогнать по строке». Если расхождение растёт к концу песни, значит, найден текст другой версии: используйте «✎ Текст → Синхронизировать вручную»."}
          </p>
        </div>
      )}

      {translating && (
        <div className="row small muted">
          <span>{translating}</span>
          {translating.startsWith("Не удалось") && <button className="btn small" onClick={() => translate(true)}>Повторить</button>}
        </div>
      )}

      {editingTr && lines.length > 0 && (
        <TranslationEditor
          track={track}
          nativeLang={settings.nativeLang}
          onClose={() => setEditingTr(false)}
          onSave={async (trs) => {
            const next: Track = {
              ...track,
              manualTranslation: true,
              translatedTo: settings.nativeLang,
              lines: track.lines.map((l, i) => ({ ...l, translation: trs[i] || undefined })),
            };
            setTrack(next);
            setTranslating(null);
            await storage.saveTrack(next);
          }}
        />
      )}

      {(editing || (!lines.length && !tapSync)) && (
        <LyricsEditor
          track={track}
          duration={duration}
          onChange={applyLines}
          onStartTapSync={startTapSync}
          onClose={lines.length ? () => setEditing(false) : undefined}
        />
      )}

      {/* ---------- весь текст ---------- */}
      {lines.length > 0 && !tapSync && (
        <p className="small dim" style={{ margin: "0 0 -6px" }}>
          Нажмите на слово — разбор и перевод · на ▶ время — перемотка · 🔍 — разбор всей строки
        </p>
      )}
      {lines.length > 0 && !tapSync && (
        <LyricsList
          lines={lines}
          idx={idx}
          loopIdx={loopIdx}
          showTr={showTr}
          listRef={listRef}
          calibrating={calibrating}
          onSeek={(i) => {
            userScrollUntil.current = 0;
            if (calibrating) calibrateTo(i);
            else seekLine(i);
          }}
          onAnalyze={(i) => openAnalysis(lines[i].text, i)}
          onWord={(word, i) => openAnalysis(word, i)}
          onUserScroll={() => (userScrollUntil.current = Date.now() + 5000)}
        />
      )}

      <p className="small dim">
        Клавиши: <kbd>Пробел</kbd> пауза · <kbd>↑</kbd>/<kbd>↓</kbd> строка · <kbd>←</kbd>/<kbd>→</kbd> ±5 с · <kbd>L</kbd> цикл · <kbd>T</kbd> перевод · <kbd>[</kbd>/<kbd>]</kbd> сдвиг текста
      </p>

      {analysis && (
        <AnalysisCard
          req={analysis}
          track={track}
          nativeLang={settings.nativeLang}
          onClose={() => setAnalysis(null)}
          onSave={saveToDictionary}
          isSaved={savedPhrases.has(analysis.phrase.toLowerCase())}
        />
      )}
    </div>
  );
}

const LyricsList = memo(function LyricsList({
  lines, idx, loopIdx, showTr, listRef, calibrating, onSeek, onAnalyze, onWord, onUserScroll,
}: {
  calibrating: boolean;
  onUserScroll: () => void;
  lines: LyricLine[];
  idx: number;
  loopIdx: number | null;
  showTr: boolean;
  listRef: React.RefObject<HTMLDivElement | null>;
  onSeek: (i: number) => void;
  onAnalyze: (i: number) => void;
  onWord: (word: string, i: number) => void;
}) {
  return (
    <div
      className={`lyrics ${calibrating ? "calibrating" : ""}`}
      ref={listRef}
      data-testid="lyrics"
      onWheel={onUserScroll}
      onTouchMove={onUserScroll}
      onPointerDown={(e) => e.target === e.currentTarget && onUserScroll() /* перетаскивание полосы прокрутки */}
    >
      {lines.map((l, i) => (
        <div
          key={i}
          data-idx={i}
          className={`lyric ${i === idx ? "active" : ""} ${i < idx ? "past" : ""}`}
          onClick={() => onSeek(i)}
        >
          <span className="ts" title="Перемотать сюда">{loopIdx === i ? "🔁" : <>▶ {formatTime(l.time)}</>}</span>
          <div className="lt">
            <div>
              {tokenize(l.text).map((tk, k) =>
                tk.isWord && !calibrating ? (
                  <span
                    key={k}
                    className="w"
                    onClick={(e) => {
                      if (window.getSelection()?.toString().trim()) return;
                      e.stopPropagation();
                      onWord(tk.word, i);
                    }}
                  >
                    {tk.word}
                  </span>
                ) : (
                  <span key={k}>{tk.word}</span>
                ),
              )}
            </div>
            {showTr && l.translation && <div className="ltr">{l.translation}</div>}
          </div>
          <button
            className="btn small ghost lx"
            onClick={(e) => { e.stopPropagation(); onAnalyze(i); }}
            aria-label="Разобрать строку"
            title="AI-разбор строки"
          >
            🔍
          </button>
        </div>
      ))}
    </div>
  );
});
