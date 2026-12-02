"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { playClip } from "@/lib/audioEngine";
import { getEntryClip } from "@/lib/sync";
import { onDataChange, storage } from "@/lib/db";
import { speak } from "@/lib/tts";
import type { DictionaryEntry } from "@/lib/types";

export default function DictionaryPage() {
  const [items, setItems] = useState<DictionaryEntry[] | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const load = () => storage.listDictionary().then(setItems);
    void load();
    return onDataChange((src) => src === "sync" && void load());
  }, []);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!items) return [];
    if (!s) return items;
    return items.filter((e) => [e.phrase, e.translation, e.contextLine, e.trackTitle].some((x) => x?.toLowerCase().includes(s)));
  }, [items, q]);

  async function remove(id: string) {
    await storage.deleteEntry(id);
    setItems((xs) => xs?.filter((x) => x.id !== id) ?? null);
  }

  function exportCsv() {
    if (!items?.length) return;
    const esc = (s = "") => `"${s.replace(/"/g, '""')}"`;
    const rows = [["phrase", "translation", "context", "context_translation", "song", "artist"], ...items.map((e) => [e.phrase, e.translation, e.contextLine, e.contextTranslation ?? "", e.trackTitle ?? "", e.trackArtist ?? ""])];
    const blob = new Blob(["﻿" + rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "lyrilingo-dictionary.csv";
    a.click();
  }

  const due = items?.filter((e) => e.nextReview <= Date.now()).length ?? 0;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1>Мой словарь</h1>
          <div className="small muted">{items?.length ?? 0} фраз · {due} к повторению</div>
        </div>
        <div className="row">
          <button className="btn small" onClick={exportCsv} disabled={!items?.length}>⬇ CSV (Anki)</button>
          <Link className="btn small primary" href="/trainer">🎯 Повторить</Link>
        </div>
      </div>
      <input className="input" placeholder="Поиск по фразам, переводу, песням…" value={q} onChange={(e) => setQ(e.target.value)} />

      {items === null ? (
        <div className="skeleton" />
      ) : filtered.length === 0 ? (
        <div className="card empty">
          <div className="icon">📒</div>
          <p>{items.length ? "Ничего не найдено" : "Пока пусто. Нажмите на слово в песне и сохраните разбор кнопкой «В словарь»."}</p>
        </div>
      ) : (
        <div className="stack">
          {filtered.map((e) => (
            <div key={e.id} className="card" style={{ padding: 14 }}>
              <div className="entry">
                <div className="grow" onClick={() => setOpen(open === e.id ? null : e.id)} style={{ cursor: "pointer" }}>
                  <div className="row" style={{ gap: 8 }}>
                    <b style={{ fontSize: "1.1rem" }}>{e.phrase}</b>
                    <span className="badge">ур. {e.box}</span>
                  </div>
                  <div>{e.translation}</div>
                  <div className="small muted" style={{ marginTop: 4 }}>«{e.contextLine}»{e.trackTitle && <> — {e.trackTitle}</>}</div>
                </div>
                <div className="row" style={{ flexDirection: "column", gap: 6 }}>
                  {e.clip || e.clipPath ? (
                    <button className="btn small" onClick={async () => { const c = await getEntryClip(e).catch(() => null); if (c) playClip(c); }} title="Отрывок из песни">🎵</button>
                  ) : null}
                  <button className="btn small" onClick={() => speak(e.phrase, e.language, 0.8)} title="Озвучить">🔊</button>
                </div>
              </div>
              {open === e.id && (
                <div className="stack small" style={{ marginTop: 10, gap: 8 }}>
                  {e.contextTranslation && <div className="muted">Перевод строки: {e.contextTranslation}</div>}
                  {e.analysis?.contextMeaning && <div>{e.analysis.contextMeaning}</div>}
                  {e.analysis?.breakdown.map((b, i) => (
                    <div className="term" key={i}><b>{b.term}</b> — {b.explanation}</div>
                  ))}
                  {e.analysis?.examples.map((x, i) => (
                    <div className="example" key={i}><b>{x.text}</b><div>{x.translation}</div></div>
                  ))}
                  <div className="row">
                    {e.trackId && <Link className="btn small" href={`/track/${e.trackId}`}>Открыть песню</Link>}
                    <button className="btn small danger" onClick={() => remove(e.id)}>Удалить</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
