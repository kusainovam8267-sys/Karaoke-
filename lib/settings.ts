"use client";
import { useEffect, useState } from "react";

export interface Settings {
  /** Родной язык — на него переводим */
  nativeLang: string;
  /** Язык песен по умолчанию */
  targetLang: string;
  /** Необязательный личный ключ OpenRouter (хранится только в этом браузере) */
  openrouterKey: string;
  openrouterModel: string;
  showTranslation: boolean;
}

export const LANGUAGES: Record<string, string> = {
  en: "Английский",
  es: "Испанский",
  fr: "Французский",
  de: "Немецкий",
  it: "Итальянский",
  pt: "Португальский",
  ko: "Корейский",
  ja: "Японский",
  zh: "Китайский",
  tr: "Турецкий",
  ru: "Русский",
  uk: "Украинский",
  kk: "Казахский",
};

const DEFAULTS: Settings = {
  nativeLang: "ru",
  targetLang: "en",
  openrouterKey: "",
  openrouterModel: "",
  showTranslation: true,
};

const KEY = "lyrilingo.settings";

export function loadSettings(): Settings {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватный режим */
  }
  window.dispatchEvent(new Event("lyrilingo-settings"));
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    setS(loadSettings());
    const on = () => setS(loadSettings());
    window.addEventListener("lyrilingo-settings", on);
    return () => window.removeEventListener("lyrilingo-settings", on);
  }, []);
  return [
    s,
    (patch) => {
      const next = { ...loadSettings(), ...patch };
      saveSettings(next);
      setS(next);
    },
  ];
}

/** Заголовки для API-запросов: личный ключ пользователя, если задан */
export function aiHeaders(): Record<string, string> {
  const s = loadSettings();
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (s.openrouterKey) h["x-openrouter-key"] = s.openrouterKey;
  if (s.openrouterModel) h["x-openrouter-model"] = s.openrouterModel;
  return h;
}
