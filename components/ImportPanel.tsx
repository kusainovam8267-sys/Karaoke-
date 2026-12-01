"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeBlob } from "@/lib/audioEngine";
import { findLyrics, getServerStatus, guessMeta, separateStems, transcribe } from "@/lib/client";
import { storage } from "@/lib/db";
import { uid } from "@/lib/id";
import { LANGUAGES, useSettings } from "@/lib/settings";
import type { LyricLine, LyricsSource, ServerStatus, Track, TrackMode } from "@/lib/types";
import { fetchYoutubeMeta, parseYoutubeId } from "@/lib/youtube";

/* Только НЕ медийные типы: тогда Chrome на Android не подставляет камеру, диктофон и галерею,
   а открывает обычный выбор файлов (Загрузки, «Мои файлы»). Формат проверяем сами в pickFile. */
const FILES_ACCEPT = "application/octet-stream,application/ogg";

type Step = { text: string; state: "run" | "ok" | "warn" | "err" };

export default function ImportPanel() {
  const router = useRouter();
  const [settings] = useSettings();
  const [tab, setTab] = useState<"file" | "youtube">("file");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [lang, setLang] = useState("en");
  const [useDemucs, setUseDemucs] = useState(false);
  const [useWhisper, setUseWhisper] = useState(true);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const anyRef = useRef<HTMLInputElement>(null);
  const [pickErr, setPickErr] = useState("");

  useEffect(() => {
    getServerStatus().then((s) => {
      setStatus(s);
      setUseDemucs(s.separation);
    });
  }, []);
  useEffect(() => setLang(settings.targetLang), [settings.targetLang]);

  // файл, присланный через «Поделиться» (Web Share Target, см. public/sw.js)
  useEffect(() => {
    if (!location.search.includes("shared=1") || !("caches" in window)) return;
    (async () => {
      const cache = await caches.open("lyrilingo-share");
      const res = await cache.match("/shared-audio");
      if (!res) return;
      const name = decodeURIComponent(res.headers.get("X-File-Name") || "shared-audio.mp3");
      const blob = await res.blob();
      await cache.delete("/shared-audio");
      setTab("file");
      pickFile(new File([blob], name, { type: blob.type }));
      history.replaceState(null, "", "/");
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushStep = (text: string, state: Step["state"] = "run") =>
    setSteps((s) => [...s.map((x) => (x.state === "run" ? { ...x, state: "ok" as const } : x)), { text, state }]);
  const patchLast = (patch: Partial<Step>) => setSteps((s) => s.map((x, i) => (i === s.length - 1 ? { ...x, ...patch } : x)));

  const pickFile = (f: File | null | undefined) => {
    if (!f) return;
    // выбор идёт без фильтра (иначе Android прячет «Файлы»/«Загрузки»), поэтому проверяем сами
    const okExt = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|mp4|m4v|mov|3gp|amr|wma)$/i.test(f.name);
    if (!okExt && !/^(audio|video)\//.test(f.type)) {
      setPickErr(`«${f.name}» не похож на аудиофайл. Выберите MP3, M4A, WAV, OGG, FLAC или видео MP4.`);
      return;
    }
    setPickErr("");
    setFile(f);
    const g = guessMeta(f.name);
    setArtist(g.artist);
    setTitle(g.title);
  };

  const onUrlChange = async (v: string) => {
    setUrl(v);
    const id = parseYoutubeId(v);
    if (!id) return;
    const meta = await fetchYoutubeMeta(id);
    if (meta) {
      const g = guessMeta(meta.title);
      setTitle(g.title);
      setArtist(g.artist || meta.author.replace(/\s*-\s*Topic$|VEVO$/i, "").trim());
    }
  };

  async function resolveLyrics(duration: number, whisperSource?: Blob): Promise<{ lines: LyricLine[]; source: LyricsSource }> {
    pushStep("Ищем текст с тайм-кодами в LRCLIB…");
    try {
      const res = await findLyrics(artist, title, duration);
      if (res?.synced) {
        patchLast({ text: `Найден синхронизированный текст (${res.lines.length} строк)`, state: "ok" });
        return { lines: res.lines, source: "lrclib" };
      }
      if (res && !res.synced) patchLast({ text: "Найден текст без тайм-кодов", state: "warn" });
      else patchLast({ text: "В LRCLIB текст не найден", state: "warn" });

      if (whisperSource && useWhisper && status?.whisper) {
        pushStep("Распознаём текст и тайм-коды через Whisper…");
        try {
          const lines = await transcribe(whisperSource, lang, duration);
          patchLast({ text: `Whisper распознал ${lines.length} строк`, state: "ok" });
          return { lines, source: "whisper" };
        } catch (e) {
          patchLast({ text: `Whisper: ${e instanceof Error ? e.message : e}`, state: "warn" });
        }
      }
      if (res) return { lines: res.lines, source: "manual" };
    } catch (e) {
      patchLast({ text: `Поиск текста: ${e instanceof Error ? e.message : e}`, state: "warn" });
    }
    return { lines: [], source: "none" };
  }

  async function importFile() {
    if (!file) return;
    setBusy(true);
    setSteps([]);
    try {
      pushStep("Читаем аудиофайл…");
      const buf = await decodeBlob(file).catch(() => {
        throw new Error("Браузер не смог прочитать этот файл. Попробуйте MP3 или M4A.");
      });
      const id = uid();
      let mode: TrackMode = "center";
      let instrumental: Blob | undefined;
      let vocals: Blob | undefined;
      patchLast({ text: `Аудио: ${Math.round(buf.duration)} с, ${buf.numberOfChannels === 1 ? "моно" : "стерео"}`, state: "ok" });

      if (useDemucs && status?.separation) {
        pushStep("Отделяем вокал от музыки (Demucs)…");
        try {
          const stems = await separateStems(file, (m) => patchLast({ text: m }));
          instrumental = stems.instrumental;
          vocals = stems.vocals;
          mode = "stems";
          patchLast({ text: "Дорожки «Минус» и «Вокал» готовы", state: "ok" });
        } catch (e) {
          patchLast({ text: `Demucs: ${e instanceof Error ? e.message : e}. Используем подавление вокала в браузере.`, state: "warn" });
        }
      } else {
        pushStep(
          buf.numberOfChannels === 1
            ? "Моно-файл: вырезать вокал в браузере нельзя, будет доступна только общая громкость"
            : "Вокал будет подавляться прямо в браузере (вычитание центрального канала)",
          buf.numberOfChannels === 1 ? "warn" : "ok",
        );
      }

      const whisperSrc = vocals ?? (file.size <= 25 * 1024 * 1024 ? file : undefined);
      const { lines, source } = await resolveLyrics(buf.duration, whisperSrc);

      pushStep("Сохраняем в библиотеку…");
      const track: Track = {
        id,
        title: title || file.name,
        artist,
        language: lang,
        duration: buf.duration,
        mode,
        lines,
        lyricsSource: source,
        createdAt: Date.now(),
      };
      await storage.saveAudio({ id, original: file, instrumental, vocals });
      await storage.saveTrack(track);
      patchLast({ text: "Готово!", state: "ok" });
      router.push(`/track/${id}`);
    } catch (e) {
      pushStep(`Ошибка: ${e instanceof Error ? e.message : e}`, "err");
      setBusy(false);
    }
  }

  async function importYoutube() {
    const ytId = parseYoutubeId(url);
    if (!ytId) {
      setSteps([{ text: "Не похоже на ссылку YouTube", state: "err" }]);
      return;
    }
    setBusy(true);
    setSteps([]);
    try {
      const { lines, source } = await resolveLyrics(0);
      const id = uid();
      const track: Track = {
        id,
        title: title || "YouTube",
        artist,
        language: lang,
        duration: lines.length ? lines[lines.length - 1].end : 0,
        mode: "youtube",
        youtubeId: ytId,
        lines,
        lyricsSource: source,
        createdAt: Date.now(),
      };
      await storage.saveTrack(track);
      router.push(`/track/${id}`);
    } catch (e) {
      pushStep(`Ошибка: ${e instanceof Error ? e.message : e}`, "err");
      setBusy(false);
    }
  }

  const ready = tab === "file" ? !!file && !!title : !!parseYoutubeId(url) && !!title;

  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>Добавить песню</h2>
        <div className="tabs">
          <button className={`tab ${tab === "file" ? "active" : ""}`} onClick={() => setTab("file")}>Файл</button>
          <button className={`tab ${tab === "youtube" ? "active" : ""}`} onClick={() => setTab("youtube")}>YouTube</button>
        </div>
      </div>

      {tab === "file" ? (
        <div className="stack" style={{ gap: 8 }}>
        <div
          className={`dropzone ${drag ? "drag" : ""}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pickFile(e.dataTransfer.files[0]); }}
        >
          {/* Тип application/octet-stream (не медиа) заставляет Android открыть менеджер файлов
              («Мои файлы», Загрузки, Google Диск), а не камеру/галерею/диктофон */}
          <input ref={inputRef} type="file" hidden data-testid="file-input" accept={FILES_ACCEPT}
            onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
          {file ? (
            <><b>{file.name}</b><div className="small muted">{(file.size / 1024 / 1024).toFixed(1)} МБ · нажмите, чтобы выбрать другой</div></>
          ) : (
            <><div style={{ fontSize: "1.8rem" }}>📁</div><b>Выбрать песню из файлов</b><div className="small muted">Загрузки, «Файлы», Google Диск · на компьютере можно перетащить</div></>
          )}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="small muted">Не открылись файлы? Другие способы:</span>
          <button className="btn small" type="button" onClick={() => mediaRef.current?.click()}>🎵 Музыка</button>
          <button className="btn small" type="button" onClick={() => anyRef.current?.click()}>🗂 Другой выбор</button>
          <input ref={mediaRef} type="file" accept="audio/*" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={anyRef} type="file" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <p className="small dim" style={{ margin: 0 }}>
          Самый надёжный способ на телефоне: установите приложение на экран «Домой», затем в «Моих файлах» или
          плеере зажмите песню → «Поделиться» → LyriLingo.
        </p>
        <div>
        </div>
        {pickErr && <p className="small err">{pickErr}</p>}
        </div>
      ) : (
        <div className="stack">
          <input className="input" placeholder="https://www.youtube.com/watch?v=…" value={url} onChange={(e) => onUrlChange(e.target.value)} />
          <p className="small muted">
            Видео играет через официальный плеер YouTube: звук не скачивается, поэтому вырезать вокал нельзя —
            субтитры, перевод, AI-разбор и словарь работают полностью.
          </p>
        </div>
      )}

      <div className="row">
        <label className="field">Исполнитель<input className="input" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Billie Eilish" /></label>
        <label className="field">Название<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Birds of a Feather" /></label>
        <label className="field" style={{ maxWidth: 170 }}>Язык песни
          <select className="select" value={lang} onChange={(e) => setLang(e.target.value)}>
            {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>

      {tab === "file" && status && (
        <div className="stack small">
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={useDemucs} disabled={!status.separation} onChange={(e) => setUseDemucs(e.target.checked)} />
            <span>Разделить вокал нейросетью Demucs {status.separation ? <span className="badge ok">доступно</span> : <span className="badge">нужен REPLICATE_API_TOKEN</span>}</span>
          </label>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={useWhisper && status.whisper} disabled={!status.whisper} onChange={(e) => setUseWhisper(e.target.checked)} />
            <span>Если текста нет — распознать через Whisper {status.whisper ? <span className="badge ok">доступно</span> : <span className="badge">нужен OPENAI_API_KEY</span>}</span>
          </label>
        </div>
      )}

      <div className="row">
        <button className="btn primary" disabled={!ready || busy} onClick={tab === "file" ? importFile : importYoutube}>
          {busy ? "Обрабатываем…" : "Обработать и открыть"}
        </button>
      </div>

      {steps.length > 0 && (
        <ul className="steps" aria-live="polite">
          {steps.map((s, i) => (
            <li key={i} className={s.state === "err" ? "err" : s.state === "warn" ? "warn" : s.state === "ok" ? "" : "muted"}>
              <span>{s.state === "run" ? "⏳" : s.state === "ok" ? "✅" : s.state === "warn" ? "⚠️" : "❌"}</span>
              <span>{s.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
