"use client";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DictionaryEntry, Track, TrackAudio } from "./types";

/**
 * Локальное хранилище (IndexedDB). Всё работает без сервера и без регистрации.
 * Интерфейс Storage ниже — точка расширения для Supabase-синхронизации (см. supabase/schema.sql).
 */
interface KaraokeDB extends DBSchema {
  tracks: { key: string; value: Track; indexes: { createdAt: number } };
  audio: { key: string; value: TrackAudio };
  dictionary: { key: string; value: DictionaryEntry; indexes: { nextReview: number; createdAt: number } };
}

let dbPromise: Promise<IDBPDatabase<KaraokeDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<KaraokeDB>("lyrilingo", 1, {
      upgrade(d) {
        const t = d.createObjectStore("tracks", { keyPath: "id" });
        t.createIndex("createdAt", "createdAt");
        d.createObjectStore("audio", { keyPath: "id" });
        const dict = d.createObjectStore("dictionary", { keyPath: "id" });
        dict.createIndex("nextReview", "nextReview");
        dict.createIndex("createdAt", "createdAt");
      },
    });
  }
  return dbPromise;
}

export const storage = {
  async listTracks(): Promise<Track[]> {
    const all = await (await db()).getAll("tracks");
    return all.sort((a, b) => (b.lastPlayedAt ?? b.createdAt) - (a.lastPlayedAt ?? a.createdAt));
  },
  async getTrack(id: string) {
    return (await db()).get("tracks", id);
  },
  async saveTrack(track: Track) {
    await (await db()).put("tracks", track);
  },
  async getAudio(id: string) {
    return (await db()).get("audio", id);
  },
  async saveAudio(audio: TrackAudio) {
    await (await db()).put("audio", audio);
  },
  async deleteTrack(id: string) {
    const d = await db();
    await d.delete("tracks", id);
    await d.delete("audio", id);
  },
  async listDictionary(): Promise<DictionaryEntry[]> {
    const all = await (await db()).getAll("dictionary");
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },
  async saveEntry(e: DictionaryEntry) {
    await (await db()).put("dictionary", e);
  },
  async deleteEntry(id: string) {
    await (await db()).delete("dictionary", id);
  },
  async findEntry(phrase: string, trackId?: string) {
    const all = await (await db()).getAll("dictionary");
    const p = phrase.trim().toLowerCase();
    return all.find((e) => e.phrase.trim().toLowerCase() === p && e.trackId === trackId);
  },
};
