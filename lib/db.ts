"use client";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DictionaryEntry, Track, TrackAudio } from "./types";

/**
 * Локальное хранилище (IndexedDB) — основное: приложение работает и без сети.
 * Если включена облачная синхронизация (lib/sync.ts), изменения отсюда
 * отправляются в Supabase, а изменения с других устройств приходят сюда.
 */
export interface Tombstone {
  key: string; // `${kind}:${id}`
  kind: "track" | "entry";
  id: string;
  at: number;
}

interface KaraokeDB extends DBSchema {
  tracks: { key: string; value: Track; indexes: { createdAt: number } };
  audio: { key: string; value: TrackAudio };
  dictionary: { key: string; value: DictionaryEntry; indexes: { nextReview: number; createdAt: number } };
  tombstones: { key: string; value: Tombstone };
}

let dbPromise: Promise<IDBPDatabase<KaraokeDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<KaraokeDB>("lyrilingo", 2, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          const t = d.createObjectStore("tracks", { keyPath: "id" });
          t.createIndex("createdAt", "createdAt");
          d.createObjectStore("audio", { keyPath: "id" });
          const dict = d.createObjectStore("dictionary", { keyPath: "id" });
          dict.createIndex("nextReview", "nextReview");
          dict.createIndex("createdAt", "createdAt");
        }
        if (oldVersion < 2) d.createObjectStore("tombstones", { keyPath: "key" });
      },
    });
  }
  return dbPromise;
}

/* ---------- уведомления об изменениях ---------- */

type Listener = (source: "local" | "sync") => void;
const listeners = new Set<Listener>();
/** Подписка на изменения данных (локальные правки и пришедшие с других устройств) */
export function onDataChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(source: "local" | "sync") {
  listeners.forEach((fn) => {
    try {
      fn(source);
    } catch {
      /* не ломаем остальных */
    }
  });
}

/** Демо-трек генерируется на каждом устройстве сам — в облако его не отправляем */
export const isSyncable = (id: string) => id !== "demo";

export const storage = {
  async listTracks(): Promise<Track[]> {
    const all = await (await db()).getAll("tracks");
    return all.sort((a, b) => (b.lastPlayedAt ?? b.createdAt) - (a.lastPlayedAt ?? a.createdAt));
  },
  async getTrack(id: string) {
    return (await db()).get("tracks", id);
  },
  async saveTrack(track: Track) {
    const d = await db();
    // экраны держат свою копию трека и могут не знать, что аудио уже загружено в облако
    const prev = await d.get("tracks", track.id);
    const cloudAudio = track.cloudAudio ?? prev?.cloudAudio;
    await d.put("tracks", { ...track, cloudAudio, updatedAt: Date.now() });
    emit("local");
  },
  async getAudio(id: string) {
    return (await db()).get("audio", id);
  },
  async saveAudio(audio: TrackAudio) {
    const d = await db();
    const prev = await d.get("audio", audio.id);
    await d.put("audio", { ...prev, ...audio });
  },
  async deleteTrack(id: string) {
    const d = await db();
    await d.delete("tracks", id);
    await d.delete("audio", id);
    if (isSyncable(id)) await d.put("tombstones", { key: `track:${id}`, kind: "track", id, at: Date.now() });
    emit("local");
  },
  async listDictionary(): Promise<DictionaryEntry[]> {
    const all = await (await db()).getAll("dictionary");
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },
  async saveEntry(e: DictionaryEntry) {
    await (await db()).put("dictionary", { ...e, updatedAt: Date.now() });
    emit("local");
  },
  async deleteEntry(id: string) {
    const d = await db();
    await d.delete("dictionary", id);
    await d.put("tombstones", { key: `entry:${id}`, kind: "entry", id, at: Date.now() });
    emit("local");
  },
  async findEntry(phrase: string, trackId?: string) {
    const all = await (await db()).getAll("dictionary");
    const p = phrase.trim().toLowerCase();
    return all.find((e) => e.phrase.trim().toLowerCase() === p && e.trackId === trackId);
  },
};

/** Низкоуровневые операции для движка синхронизации: не меняют updatedAt и не создают «надгробий» */
export const syncStore = {
  getTrack: async (id: string) => (await db()).get("tracks", id),
  allTracks: async () => (await db()).getAll("tracks"),
  putTrack: async (t: Track) => void (await (await db()).put("tracks", t)),
  removeTrack: async (id: string) => {
    const d = await db();
    await d.delete("tracks", id);
    await d.delete("audio", id);
  },
  getAudio: async (id: string) => (await db()).get("audio", id),
  putAudio: async (a: TrackAudio) => {
    const d = await db();
    const prev = await d.get("audio", a.id);
    await d.put("audio", { ...prev, ...a });
  },
  getEntry: async (id: string) => (await db()).get("dictionary", id),
  allEntries: async () => (await db()).getAll("dictionary"),
  putEntry: async (e: DictionaryEntry) => void (await (await db()).put("dictionary", e)),
  removeEntry: async (id: string) => void (await (await db()).delete("dictionary", id)),
  tombstones: async () => (await db()).getAll("tombstones"),
  clearTombstone: async (key: string) => void (await (await db()).delete("tombstones", key)),
  notify: () => emit("sync"),
};
