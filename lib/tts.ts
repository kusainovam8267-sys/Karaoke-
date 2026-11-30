"use client";

const VOICE_LANG: Record<string, string> = {
  en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", it: "it-IT", pt: "pt-BR", ko: "ko-KR",
  ja: "ja-JP", zh: "zh-CN", tr: "tr-TR", ru: "ru-RU", uk: "uk-UA", kk: "kk-KZ",
};

export const ttsSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Озвучка браузерным синтезатором речи (бесплатно, офлайн на большинстве устройств) */
export function speak(text: string, lang: string, rate = 1) {
  if (!ttsSupported()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const code = VOICE_LANG[lang] ?? lang;
  u.lang = code;
  u.rate = rate;
  const voices = synth.getVoices();
  const voice =
    voices.find((v) => v.lang === code && /natural|neural|google|samantha|daniel/i.test(v.name)) ??
    voices.find((v) => v.lang === code) ??
    voices.find((v) => v.lang.startsWith(lang));
  if (voice) u.voice = voice;
  synth.speak(u);
}
