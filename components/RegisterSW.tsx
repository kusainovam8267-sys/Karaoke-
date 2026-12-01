"use client";
import { useEffect } from "react";

/** Регистрирует service worker — нужен для установки на экран «Домой» и приёма файлов через «Поделиться» */
export default function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
