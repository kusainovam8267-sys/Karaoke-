"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getSyncState, subscribeSync, type SyncState } from "@/lib/sync";

/** Маленький индикатор облака в шапке: ведёт в настройки синхронизации */
export default function SyncBadge() {
  const [s, setS] = useState<SyncState>(getSyncState());
  useEffect(() => subscribeSync(setS), []);
  if (s.status === "off") return null;
  const view = {
    "signed-out": { icon: "☁️", text: "Войти", cls: "" },
    idle: { icon: "☁️", text: "✓", cls: "ok" },
    syncing: { icon: "☁️", text: "⟳", cls: "spin" },
    error: { icon: "☁️", text: "!", cls: "err" },
    off: { icon: "", text: "", cls: "" },
  }[s.status];
  const title =
    s.status === "idle" ? "Синхронизировано" : s.status === "syncing" ? s.progress || "Синхронизация…" : s.status === "error" ? s.error : "Войдите, чтобы синхронизировать устройства";
  return (
    <Link href="/settings#cloud" className={`sync-badge ${view.cls}`} title={title} aria-label={title}>
      <span aria-hidden>{view.icon}</span>
      <span className="sync-badge-text">{view.text}</span>
    </Link>
  );
}
