"use client";
import { useEffect } from "react";
import { startSync } from "@/lib/sync";

/** Запускает облачную синхронизацию при загрузке приложения (если она настроена) */
export default function SyncProvider() {
  useEffect(() => startSync(), []);
  return null;
}
