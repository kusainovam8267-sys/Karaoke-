export interface LyricLine {
  /** Начало строки, секунды */
  time: number;
  /** Конец строки (начало следующей или конец трека), секунды */
  end: number;
  text: string;
  translation?: string;
}

export type LyricsSource = "lrclib" | "whisper" | "manual" | "tap-sync" | "demo" | "none";

/**
 * Как получены дорожки:
 *  - stems: настоящие стемы (Demucs) — отдельные blobs "минус" и "вокал";
 *  - center: исходный стерео-микс, вокал подавляется в реальном времени
 *    (вычитание центрального канала) прямо в браузере;
 *  - youtube: проигрывание через официальный плеер YouTube, микшер недоступен.
 */
export type TrackMode = "stems" | "center" | "youtube";

export interface Track {
  id: string;
  title: string;
  artist: string;
  language: string;
  duration: number;
  mode: TrackMode;
  youtubeId?: string;
  lines: LyricLine[];
  lyricsSource: LyricsSource;
  /** Сдвиг текста относительно аудио, секунды (+ = текст позже). Нужен, если версия LRC не совпадает с файлом */
  lyricsOffset?: number;
  /** Перевод вставлен пользователем — автоперевод через AI его не перезаписывает */
  manualTranslation?: boolean;
  /** Язык, на который переведены lines[].translation */
  translatedTo?: string;
  createdAt: number;
  lastPlayedAt?: number;
  /** Время последнего изменения (мс) — для синхронизации между устройствами */
  updatedAt?: number;
  /** Пути аудиофайлов в облачном хранилище (Supabase Storage), если уже загружены */
  cloudAudio?: { original?: string; instrumental?: string; vocals?: string };
}

/** Аудио хранится отдельно от метаданных, чтобы список треков грузился быстро */
export interface TrackAudio {
  id: string;
  original?: Blob;
  instrumental?: Blob;
  vocals?: Blob;
}

export interface TermBreakdown {
  term: string;
  type: "slang" | "idiom" | "contraction" | "grammar" | "phrasal-verb" | "cultural" | "other";
  explanation: string;
}

export interface UsageExample {
  text: string;
  translation: string;
  source: string;
}

export interface PhraseAnalysis {
  phrase: string;
  translation: string;
  contextMeaning: string;
  breakdown: TermBreakdown[];
  examples: UsageExample[];
  tone: { label: string; explanation: string };
  pronunciationTip?: string;
  /** true — ответ из встроенного офлайн-словаря, а не от нейросети */
  offline?: boolean;
  /** Почему не сработал AI: нет ключа на этом устройстве или ошибка сервиса */
  aiError?: string;
  noKey?: boolean;
}

export interface DictionaryEntry {
  id: string;
  phrase: string;
  translation: string;
  contextLine: string;
  contextTranslation?: string;
  trackId?: string;
  trackTitle?: string;
  trackArtist?: string;
  start?: number;
  end?: number;
  analysis?: PhraseAnalysis;
  /** Короткий WAV-отрывок строки из песни */
  clip?: Blob;
  /** Путь клипа в облаке */
  clipPath?: string;
  updatedAt?: number;
  language: string;
  createdAt: number;
  /** Коробка Лейтнера 0..5 */
  box: number;
  nextReview: number;
  reviews: number;
}

export interface ServerStatus {
  llm: boolean;
  llmModel?: string;
  whisper: boolean;
  separation: boolean;
}
