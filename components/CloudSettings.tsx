"use client";
import { useEffect, useState } from "react";
import { cloudConfigured } from "@/lib/supabase";
import { getSyncState, signIn, signOut, signUp, subscribeSync, syncNow, type SyncState } from "@/lib/sync";

function ago(ts?: number) {
  if (!ts) return "ещё не было";
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "только что";
  if (s < 3600) return `${Math.round(s / 60)} мин назад`;
  return new Date(ts).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Раздел «Синхронизация устройств» в настройках */
export default function CloudSettings() {
  const [s, setS] = useState<SyncState>(getSyncState());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => subscribeSync(setS), []);

  if (!cloudConfigured)
    return (
      <div className="card stack" id="cloud">
        <h2>☁️ Синхронизация устройств</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Выключена: в Vercel не заданы ключи Supabase (<code>NEXT_PUBLIC_SUPABASE_URL</code> и <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>).
          После их добавления и пересборки здесь появится вход, а песни, переводы и словарь начнут синхронизироваться между ноутбуком и телефоном.
        </p>
      </div>
    );

  const act = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r === "confirm-email")
        setMsg({ ok: true, text: "Аккаунт создан. Подтвердите email по ссылке из письма — или отключите подтверждение в Supabase (см. инструкцию) и нажмите «Войти»." });
      else if (okText) setMsg({ ok: true, text: okText });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack" id="cloud">
      <h2>☁️ Синхронизация устройств</h2>
      {s.status === "signed-out" ? (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            Войдите под одним и тем же аккаунтом на ноутбуке и телефоне — песни (вместе с аудио), тексты, переводы и словарь
            будут одинаковыми везде. Без входа всё продолжает работать только на этом устройстве.
          </p>
          <form
            className="stack"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => signIn(email, password));
            }}
          >
            <label className="field">Email
              <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="field">Пароль (минимум 6 символов)
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
            </label>
            <div className="row">
              <button className="btn primary" type="submit" disabled={busy}>Войти</button>
              <button className="btn" type="button" disabled={busy || !email || password.length < 6} onClick={() => act(() => signUp(email, password))}>
                Создать аккаунт
              </button>
            </div>
          </form>
          <p className="small dim" style={{ margin: 0 }}>Первый раз — «Создать аккаунт», на втором устройстве — «Войти» с теми же данными.</p>
        </>
      ) : (
        <>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <b>{s.email}</b>
              <div className="small muted">
                {s.status === "syncing" ? s.progress || "Синхронизация…" : s.status === "error" ? "" : `Синхронизировано: ${ago(s.lastSync)}`}
              </div>
            </div>
            <span className={`badge ${s.status === "error" ? "warn" : "ok"}`}>
              {s.status === "syncing" ? "⟳ идёт" : s.status === "error" ? "ошибка" : "✓ включена"}
            </span>
          </div>
          {s.status === "error" && <p className="small err" style={{ margin: 0 }}>{s.error}</p>}
          <div className="row">
            <button className="btn" disabled={s.status === "syncing"} onClick={() => syncNow()}>⟳ Синхронизировать сейчас</button>
            <button className="btn ghost" onClick={() => act(signOut, "Вы вышли. Данные остались на этом устройстве.")}>Выйти</button>
          </div>
          <p className="small dim" style={{ margin: 0 }}>
            Синхронизация идёт сама: после изменений, при открытии приложения и раз в несколько минут. Аудио песни с другого
            устройства скачивается при первом открытии этой песни.
          </p>
        </>
      )}
      {msg && <p className={`small ${msg.ok ? "ok" : "err"}`} style={{ margin: 0 }}>{msg.text}</p>}
    </div>
  );
}
