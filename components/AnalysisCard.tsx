"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { explainPhrase } from "@/lib/client";
import { speak, ttsSupported } from "@/lib/tts";
import type { PhraseAnalysis, Track } from "@/lib/types";

const TYPE_LABEL: Record<string, string> = {
  slang: "сленг", idiom: "идиома", contraction: "сокращение", grammar: "грамматика",
  "phrasal-verb": "фразовый глагол", cultural: "культура", other: "другое",
};

export interface AnalysisRequest {
  phrase: string;
  lineIdx: number;
}

interface Props {
  req: AnalysisRequest;
  track: Track;
  nativeLang: string;
  onClose: () => void;
  onSave: (analysis: PhraseAnalysis) => Promise<void>;
  isSaved: boolean;
}

export default function AnalysisCard({ req, track, nativeLang, onClose, onSave, isSaved }: Props) {
  const [data, setData] = useState<PhraseAnalysis | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(isSaved);
  const [attempt, setAttempt] = useState(0);
  const line = track.lines[req.lineIdx];

  useEffect(() => {
    let alive = true;
    setData(null);
    const context = track.lines.slice(Math.max(0, req.lineIdx - 2), req.lineIdx + 3).map((l) => l.text);
    explainPhrase({ phrase: req.phrase, line: line?.text ?? req.phrase, context, track, to: nativeLang }).then((d) => {
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
    // перезапрашиваем только при смене фразы/трека, а не при каждом обновлении перевода
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req.phrase, req.lineIdx, track.id, nativeLang, attempt]);

  useEffect(() => setSaved(isSaved), [isSaved]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Разбор фразы" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap" }}>
          <div className="grow">
            <div className="phrase">{req.phrase}</div>
            {line && <div className="small muted">«{line.text}»</div>}
          </div>
          <button className="btn icon ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        {ttsSupported() && (
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn small" onClick={() => speak(req.phrase, track.language, 0.6)}>🐢 Медленно</button>
            <button className="btn small" onClick={() => speak(req.phrase, track.language, 1)}>🔊 Обычно</button>
          </div>
        )}

        {!data ? (
          <section>
            <h4>Виртуальный носитель думает…</h4>
            <div className="skeleton" style={{ width: "70%" }} />
            <div className="skeleton" />
            <div className="skeleton" style={{ width: "85%" }} />
          </section>
        ) : (
          <>
            {data.noKey && (
              <div className="card stack" style={{ marginTop: 14, padding: 14, gap: 8, background: "var(--bg-2)", borderColor: "var(--warn)" }}>
                <b className="warn">AI не подключён на этом устройстве</b>
                <p className="small" style={{ margin: 0 }}>
                  Ключ OpenRouter хранится в том браузере, где его ввели. Откройте «Настройки» здесь и вставьте ключ ещё раз —
                  или добавьте его в Vercel, чтобы он работал на всех устройствах сразу.
                </p>
                <div><Link className="btn small primary" href="/settings">⚙️ Открыть настройки</Link></div>
              </div>
            )}
            {data.aiError && (
              <div className="card stack" style={{ marginTop: 14, padding: 14, gap: 8, background: "var(--bg-2)", borderColor: "var(--err)" }}>
                <b className="err">AI не ответил</b>
                <p className="small" style={{ margin: 0 }}>{data.aiError}</p>
                <div><button className="btn small" onClick={() => setAttempt((a) => a + 1)}>↻ Повторить</button></div>
              </div>
            )}
            {data.offline && (data.translation || data.breakdown.length > 0) && (
              <div className="badge warn" style={{ marginTop: 12 }}>ответ из встроенного словаря сленга</div>
            )}
            {data.translation && (
              <section>
                <h4>Перевод</h4>
                <div style={{ fontSize: "1.15rem", fontWeight: 700 }}>{data.translation}</div>
              </section>
            )}
            {data.contextMeaning && (
              <section>
                <h4>Смысл в этой песне</h4>
                <p>{data.contextMeaning}</p>
              </section>
            )}
            {data.breakdown.length > 0 && (
              <section>
                <h4>Сленг, сокращения, идиомы</h4>
                {data.breakdown.map((b, i) => (
                  <div className="term" key={i}>
                    <div className="row" style={{ gap: 6 }}>
                      <b>{b.term}</b>
                      <span className="badge accent">{TYPE_LABEL[b.type] ?? b.type}</span>
                    </div>
                    <div className="small">{b.explanation}</div>
                  </div>
                ))}
              </section>
            )}
            {data.examples.length > 0 && (
              <section>
                <h4>Как говорят носители</h4>
                {data.examples.map((ex, i) => (
                  <div className="example" key={i}>
                    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
                      <b>{ex.text}</b>
                      {ttsSupported() && (
                        <button className="btn small ghost" onClick={() => speak(ex.text, track.language, 0.9)} aria-label="Озвучить">🔊</button>
                      )}
                    </div>
                    <div className="small">{ex.translation}</div>
                    {ex.source && <div className="small dim">{ex.source}</div>}
                  </div>
                ))}
              </section>
            )}
            {(data.tone?.label || data.tone?.explanation) && (
              <section>
                <h4>Эмоциональный окрас</h4>
                <span className="badge pink">{data.tone.label}</span>
                {data.tone.explanation && <p className="small" style={{ marginTop: 6 }}>{data.tone.explanation}</p>}
              </section>
            )}
            {data.pronunciationTip && (
              <section>
                <h4>Произношение</h4>
                <p className="small">{data.pronunciationTip}</p>
              </section>
            )}
            {(data.translation || data.breakdown.length > 0) && (
            <div className="row" style={{ marginTop: 18 }}>
              <button
                className={`btn ${saved ? "" : "pink"}`}
                disabled={saved || saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onSave(data);
                    setSaved(true);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {saved ? "✓ В словаре" : saving ? "Сохраняем…" : "＋ В словарь"}
              </button>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
