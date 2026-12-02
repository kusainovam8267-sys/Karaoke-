"use client";
import { useMemo, useState } from "react";
import { aiAvailable, translateLines } from "@/lib/client";
import type { Track } from "@/lib/types";

interface Props {
  track: Track;
  nativeLang: string;
  onSave: (translations: string[]) => Promise<void> | void;
  onClose: () => void;
}

/** Заголовки разделов, которые сайты с переводами вставляют в текст */
const SECTION_RE =
  /^[\[(]?\s*(куплет|припев|пред-?припев|бридж|переход|проигрыш|интро|аутро|вступление|концовка|verse|chorus|pre-?chorus|hook|bridge|intro|outro|refrain)(?=[\s:\d\])]|$)[^\])]{0,20}[\])]?\s*:?\s*(\d+)?\s*:?$/iu;

/** Вставленный перевод → строки без пустых, тайм-кодов и заголовков вида «Припев:» */
export function parseTranslation(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, "").trim())
    .filter((l) => l && !/^\[.*\]$/.test(l) && !SECTION_RE.test(l));
}

const isBacking = (s: string) => /^\(.*\)$/.test(s.trim());

/**
 * Раскладываем строки перевода по строкам оригинала.
 * Если строк перевода ровно столько, сколько строк оригинала без бэк-вокала «(…)»,
 * значит, переводчик пропустил подпевки — пропускаем их и мы.
 */
export function alignTranslation(originals: string[], tr: string[]): string[] {
  const main = originals.map((o, i) => (isBacking(o) ? -1 : i)).filter((i) => i >= 0);
  if (tr.length !== originals.length && tr.length === main.length && main.length < originals.length) {
    const out = originals.map(() => "");
    main.forEach((oi, k) => (out[oi] = tr[k]));
    return out;
  }
  return tr.slice();
}

export default function TranslationEditor({ track, nativeLang, onSave, onClose }: Props) {
  const originals = useMemo(() => track.lines.map((l) => l.text), [track.lines]);
  // rows может быть длиннее оригинала: «лишние» строки перевода ждут внизу, пока их не сдвинут вверх
  const [rows, setRows] = useState<string[]>(() => track.lines.map((l) => l.translation ?? ""));
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const filled = rows.slice(0, originals.length).filter((r) => r.trim()).length;
  const extra = rows.slice(originals.length).filter((r) => r.trim());

  const update = (next: string[]) => {
    setRows(next);
    setSaved(false);
  };

  function applyPaste() {
    const tr = parseTranslation(paste);
    if (!tr.length) return setMsg("Вставьте текст перевода — по одной строке перевода на строку песни.");
    const aligned = alignTranslation(originals, tr);
    update(aligned);
    const diff = tr.length - originals.length;
    setMsg(
      diff === 0
        ? `Отлично: ${tr.length} строк перевода — ровно по строкам песни. Проверьте и сохраните.`
        : aligned.length === originals.length && tr.length < originals.length
          ? `Строк перевода ${tr.length}, в песне ${originals.length}: подпевки в скобках пропущены автоматически. Проверьте пары ниже.`
          : diff > 0
            ? `В переводе на ${diff} строк больше, чем в песне. Найдите место, где пары разъехались, и нажмите ⤒ у лишней строки.`
            : `В переводе на ${-diff} строк меньше. Где перевод «убежал» вверх, нажмите ⤓, чтобы вставить пустую строку.`,
    );
  }

  /** ⤓ вставить пустую строку перевода перед i (всё ниже сдвигается вниз) */
  const shiftDown = (i: number) => update([...rows.slice(0, i), "", ...rows.slice(i)]);
  /** ⤒ удалить перевод строки i (всё ниже поднимается вверх) */
  const shiftUp = (i: number) => update([...rows.slice(0, i), ...rows.slice(i + 1)]);
  /** ⇄ склеить перевод строки i со следующей (если переводчик разбил одну строку на две) */
  const merge = (i: number) =>
    update([...rows.slice(0, i), [rows[i], rows[i + 1]].filter(Boolean).join(" "), ...rows.slice(i + 2)]);

  async function fillWithAi() {
    const empty = originals.map((_, i) => i).filter((i) => !rows[i]?.trim());
    if (!empty.length) return setMsg("Все строки уже переведены.");
    if (!(await aiAvailable())) return setMsg("AI не подключён на этом устройстве — добавьте ключ в «Настройках».");
    setBusy(true);
    setMsg(`AI переводит ${empty.length} пустых строк…`);
    try {
      const subset: Track = { ...track, lines: empty.map((i) => track.lines[i]) };
      const tr = await translateLines(subset, nativeLang, (sec) => setMsg(`Модель занята — повтор через ${sec} с…`));
      const next = rows.slice();
      while (next.length < originals.length) next.push("");
      empty.forEach((oi, k) => (next[oi] = tr[k] || ""));
      update(next);
      setMsg("Готово: пустые строки заполнены AI. Ваш перевод не тронут.");
    } catch (e) {
      setMsg(`Не удалось: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    await onSave(originals.map((_, i) => (rows[i] ?? "").trim()));
    setSaved(true);
    setMsg("Перевод сохранён к песне.");
  }

  return (
    <div className="card stack" data-testid="translation-editor">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>🌐 Свой перевод песни</h3>
        <button className="btn small ghost" onClick={onClose}>Закрыть</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Вставьте готовый перевод: по строке на строку песни. Пустые строки, тайм-коды и заголовки вроде «Припев:» уберутся сами.
      </p>
      <textarea
        className="textarea"
        style={{ fontFamily: "inherit", fontSize: "0.95rem", minHeight: 110 }}
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
        placeholder={"Иногда это длится в любви,\nа иногда вместо этого ранит…"}
      />
      <div className="row">
        <button className="btn primary" onClick={applyPaste} disabled={!paste.trim()}>↧ Разложить по строкам</button>
        <button className="btn" style={{ whiteSpace: "normal" }} onClick={fillWithAi} disabled={busy}>🤖 Дозаполнить пустые через AI</button>
      </div>
      {msg && <p className="small warn" style={{ margin: 0 }}>{msg}</p>}

      <div className="row small muted" style={{ justifyContent: "space-between" }}>
        <span>Переведено {filled} из {originals.length}</span>
        <span className="dim">⤓ вставить пустую · ⤒ удалить · ⇄ склеить со следующей</span>
      </div>

      <div className="tr-table">
        {originals.map((o, i) => (
          <div key={i} className={`tr-row ${isBacking(o) ? "backing" : ""}`}>
            <div className="tr-orig">
              <span className="dim">{i + 1}.</span> {o}
            </div>
            <div className="tr-edit">
              <textarea
                className="input tr-input"
                rows={2}
                value={rows[i] ?? ""}
                placeholder="перевод строки"
                onChange={(e) => {
                  const next = rows.slice();
                  while (next.length <= i) next.push("");
                  next[i] = e.target.value;
                  update(next);
                }}
              />
              <button className="btn small ghost" title="Вставить пустую строку перевода здесь (сдвинуть вниз)" onClick={() => shiftDown(i)}>⤓</button>
              <button className="btn small ghost" title="Удалить этот перевод (поднять нижние)" onClick={() => shiftUp(i)}>⤒</button>
              <button className="btn small ghost" title="Склеить со следующей строкой перевода" onClick={() => merge(i)} disabled={i + 1 >= rows.length}>⇄</button>
            </div>
          </div>
        ))}
      </div>

      {extra.length > 0 && (
        <p className="small warn" style={{ margin: 0 }}>
          Ещё {extra.length} строк перевода не поместились (например: «{extra[0]}»). Удалите лишние строки выше кнопкой ⤒ — они поднимутся.
        </p>
      )}

      <div className="row">
        <button className="btn pink" onClick={save} disabled={saved}>{saved ? "✓ Сохранено" : "💾 Сохранить перевод"}</button>
        <button className="btn ghost" onClick={() => update(originals.map(() => ""))}>Очистить</button>
      </div>
    </div>
  );
}
