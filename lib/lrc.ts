import type { LyricLine } from "./types";

const TIME_RE = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

/** Разбор LRC: поддерживает несколько тайм-кодов на строку и мета-теги ([ar:], [ti:]) */
export function parseLrc(lrc: string, duration?: number): LyricLine[] {
  const raw: { time: number; text: string }[] = [];
  for (const rawLine of lrc.split(/\r?\n/)) {
    const stamps: number[] = [];
    let m: RegExpExecArray | null;
    TIME_RE.lastIndex = 0;
    while ((m = TIME_RE.exec(rawLine))) {
      stamps.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(":", ".")));
    }
    if (!stamps.length) continue;
    const text = rawLine.replace(TIME_RE, "").replace(/<\d+:\d+(?:\.\d+)?>/g, "").trim();
    for (const t of stamps) raw.push({ time: t, text });
  }
  raw.sort((a, b) => a.time - b.time);
  // пустые строки в LRC обычно отмечают проигрыш — используем их как конец предыдущей строки
  return withEnds(raw, duration).filter((l) => l.text.length > 0);
}

/** Максимальная длина строки: не даём строке «тянуться» через весь проигрыш */
const maxLineLen = (text: string) => Math.max(6, Math.min(14, 2.5 + text.split(/\s+/).length * 0.9));

export function withEnds(lines: { time: number; text: string; translation?: string }[], duration?: number): LyricLine[] {
  return lines.map((l, i) => {
    const next = lines[i + 1]?.time;
    const cap = l.time + maxLineLen(l.text);
    let end = next !== undefined ? Math.min(next, cap) : cap;
    if (duration && duration > l.time) end = Math.min(end, duration);
    return { ...l, end: Math.max(end, l.time + 0.3) };
  });
}

export function formatTime(sec: number, withMs = false): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  if (withMs) return `${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
  return `${m}:${String(Math.floor(s)).padStart(2, "0")}`;
}

export function toLrc(lines: LyricLine[]): string {
  return lines.map((l) => `[${formatTime(l.time, true)}]${l.text}`).join("\n");
}

/** Простой текст без тайм-кодов → строки без синхронизации (time = -1) */
export function plainToLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\[.*\]$/.test(l));
}

/** Грубая автосинхронизация: равномерно раскладываем строки по длине трека с учетом длины строк */
export function spreadEvenly(texts: string[], duration: number, intro = 0): LyricLine[] {
  const total = texts.reduce((s, t) => s + Math.max(8, t.length), 0);
  const span = Math.max(1, duration - intro - 3);
  let t = intro;
  const out: { time: number; text: string }[] = [];
  for (const text of texts) {
    out.push({ time: t, text });
    t += (Math.max(8, text.length) / total) * span;
  }
  return withEnds(out, duration);
}

export function findLineIndex(lines: LyricLine[], time: number): number {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= time + 0.05) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/** Делит строку на слова, сохраняя пунктуацию отдельно (для кликабельных слов) */
export function tokenize(text: string): { word: string; isWord: boolean }[] {
  const parts = text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*'?|[^\p{L}\p{N}]+/gu) ?? [];
  return parts.map((p) => ({ word: p, isWord: /[\p{L}\p{N}]/u.test(p) }));
}

export function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}']/gu, "");
}
