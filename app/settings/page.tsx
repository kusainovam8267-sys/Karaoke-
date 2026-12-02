"use client";
import { useEffect, useState } from "react";
import { getServerStatus } from "@/lib/client";
import { aiHeaders, LANGUAGES, useSettings } from "@/lib/settings";
import { PLANS } from "@/lib/plan";
import CloudSettings from "@/components/CloudSettings";
import type { ServerStatus } from "@/lib/types";

const MODEL_SUGGESTIONS = [
  "openai/gpt-4o-mini",
  "anthropic/claude-3.5-haiku",
  "google/gemini-2.0-flash-001",
];

export default function SettingsPage() {
  const [s, set] = useSettings();
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [check, setCheck] = useState<{ state: "idle" | "run" | "ok" | "err"; text: string }>({ state: "idle", text: "" });

  const [freeModels, setFreeModels] = useState<{ id: string; name: string }[] | null>(null);
  const [freeErr, setFreeErr] = useState("");
  async function loadFree() {
    setFreeErr("");
    try {
      const r = await fetch("/api/models");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setFreeModels(j.free);
      if (!j.free.length) setFreeErr("Сейчас на OpenRouter нет бесплатных моделей");
    } catch (e) {
      setFreeErr(`Не удалось загрузить список: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function runCheck() {
    setCheck({ state: "run", text: "" });
    try {
      const r = await fetch("/api/check", { method: "POST", headers: aiHeaders() });
      const j = await r.json();
      setCheck(r.ok ? { state: "ok", text: `Работает. Модель: ${j.model}` } : { state: "err", text: j.error || `Ошибка ${r.status}` });
    } catch (e) {
      setCheck({ state: "err", text: e instanceof Error ? e.message : String(e) });
    }
  }
  useEffect(() => {
    getServerStatus().then(setStatus);
  }, []);

  const Flag = ({ on, label, hint }: { on?: boolean; label: string; hint: string }) => (
    <div className="row" style={{ justifyContent: "space-between" }}>
      <div>
        <b>{label}</b>
        <div className="small muted">{hint}</div>
      </div>
      <span className={`badge ${on ? "ok" : "warn"}`}>{on ? "ключ задан" : "офлайн-режим"}</span>
    </div>
  );

  return (
    <div className="stack" style={{ gap: 16 }}>
      <h1>Настройки</h1>

      <CloudSettings />

      <div className="card stack">
        <h2>Языки</h2>
        <div className="row">
          <label className="field">Мой родной язык (перевод и объяснения)
            <select className="select" value={s.nativeLang} onChange={(e) => set({ nativeLang: e.target.value })}>
              {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field">Изучаю (язык песен по умолчанию)
            <select className="select" value={s.targetLang} onChange={(e) => set({ targetLang: e.target.value })}>
              {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="card stack">
        <h2>AI-сервисы на сервере</h2>
        {!status ? <div className="skeleton" /> : (
          <>
            <Flag on={status.llm || !!s.openrouterKey} label="Разбор фраз и перевод (OpenRouter)" hint={status.llm || s.openrouterKey ? `Модель: ${s.openrouterModel || status.llmModel}. Работает ли ключ — проверьте кнопкой ниже` : "Без ключа работает встроенный словарь сленга"} />
            <Flag on={status.whisper} label="Тайм-коды через Whisper" hint="OPENAI_API_KEY — если текста нет в LRCLIB" />
            <Flag on={status.separation} label="Вырезание вокала Demucs" hint="REPLICATE_API_TOKEN — иначе вокал подавляется прямо в браузере" />
          </>
        )}
        <p className="small dim">Ключи задаются в файле <code>.env.local</code> на сервере (см. <code>.env.example</code>).</p>
      </div>

      <div className="card stack">
        <h2>Личный ключ OpenRouter</h2>
        <p className="small muted">
          Необязательно. Если на сервере ключ не задан, можно указать свой — он хранится только в этом браузере и
          отправляется лишь на ваш сервер приложения для запросов к OpenRouter.
        </p>
        <label className="field">API-ключ
          <input className="input" type="password" autoComplete="off" value={s.openrouterKey} placeholder="sk-or-…" onChange={(e) => set({ openrouterKey: e.target.value.trim() })} />
        </label>
        <label className="field">Модель (необязательно)
          <input className="input" list="model-list" value={s.openrouterModel} placeholder="openai/gpt-4o-mini, anthropic/claude-3.5-haiku, …" onChange={(e) => set({ openrouterModel: e.target.value.trim() })} />
          <datalist id="model-list">
            {MODEL_SUGGESTIONS.map((m) => <option key={m} value={m} />)}
          </datalist>
        </label>
        <p className="small dim">
          Платные модели (gpt-4o-mini, claude-3.5-haiku) требуют пополненного баланса OpenRouter — разбор фразы стоит доли цента.
          Модели с «:free» в конце бесплатны, но с дневным лимитом запросов и бывают медленнее.
        </p>
        <div className="stack" style={{ gap: 8 }}>
          <div className="row">
            <button className="btn" onClick={loadFree}>🆓 Показать бесплатные модели</button>
            {freeErr && <span className="small err">{freeErr}</span>}
          </div>
          {freeModels && freeModels.length > 0 && (
            <div className="stack" style={{ gap: 6, maxHeight: 260, overflowY: "auto" }}>
              {freeModels.map((m) => (
                <button
                  key={m.id}
                  className={`btn small ${s.openrouterModel === m.id ? "on" : ""}`}
                  style={{ justifyContent: "flex-start", whiteSpace: "normal", textAlign: "left" }}
                  onClick={() => { set({ openrouterModel: m.id }); setCheck({ state: "idle", text: "" }); }}
                >
                  {s.openrouterModel === m.id ? "✓ " : ""}{m.name} <span className="dim">· {m.id}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="row">
          <button className="btn" disabled={check.state === "run"} onClick={runCheck}>
            {check.state === "run" ? "Проверяем…" : "🔌 Проверить подключение"}
          </button>
          {check.state === "ok" && <span className="small ok">✅ {check.text}</span>}
          {check.state === "err" && <span className="small err">❌ {check.text}</span>}
        </div>
      </div>

      <div className="card stack">
        <h2>Тариф</h2>
        <p className="small muted">MVP для личного использования — все функции открыты. Лимиты Freemium уже описаны в коде и включатся на этапе 2.</p>
        <div className="row" style={{ alignItems: "stretch" }}>
          {Object.values(PLANS).map((p) => (
            <div key={p.id} className="card grow" style={{ background: "var(--bg-2)", minWidth: 220 }}>
              <b>{p.name}</b>
              <ul className="small muted" style={{ paddingLeft: 18, margin: "8px 0 0" }}>
                {p.features.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
