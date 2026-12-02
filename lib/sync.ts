"use client";
import { isSyncable, onDataChange, syncStore } from "./db";
import { AUDIO_BUCKET, cloudConfigured, supabase } from "./supabase";
import type { DictionaryEntry, Track, TrackAudio } from "./types";

/**
 * Синхронизация между устройствами через Supabase.
 *
 * Локальная IndexedDB остаётся главным хранилищем (всё работает офлайн).
 * Каждая запись (трек, слово в словаре) хранится в облаке целиком как JSON
 * с меткой времени updated_at; при расхождении побеждает более позднее изменение.
 * Удаления передаются «надгробиями» (deleted = true).
 * Аудио загружается в Storage один раз; на другое устройство скачивается
 * только при первом открытии песни.
 */

export type SyncStatus = "off" | "signed-out" | "idle" | "syncing" | "error";
export interface SyncState {
  status: SyncStatus;
  email?: string;
  lastSync?: number;
  error?: string;
  progress?: string;
}

interface Row {
  id: string;
  data: Record<string, unknown>;
  updated_at: number;
  deleted: boolean;
}

const TRACKS = "sync_tracks";
const DICT = "sync_dictionary";
const LAST_SYNC_KEY = "lyrilingo.lastSync";

let state: SyncState = { status: cloudConfigured ? "signed-out" : "off" };
const listeners = new Set<(s: SyncState) => void>();

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
}
export const getSyncState = () => state;
export function subscribeSync(fn: (s: SyncState) => void) {
  listeners.add(fn);
  fn(state);
  return () => void listeners.delete(fn);
}

let userId: string | null = null;
let running = false;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Отложенная синхронизация: несколько быстрых правок отправятся одним заходом */
export function requestSync(delayMs = 2500) {
  if (!userId) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delayMs);
}

export async function syncNow(): Promise<void> {
  if (!userId) return;
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  setState({ status: "syncing", error: undefined });
  try {
    do {
      rerun = false;
      await runSync(userId);
    } while (rerun);
    const now = Date.now();
    try {
      localStorage.setItem(LAST_SYNC_KEY, String(now));
    } catch {
      /* ignore */
    }
    setState({ status: "idle", lastSync: now, progress: undefined });
  } catch (e) {
    setState({ status: "error", error: friendlyError(e), progress: undefined });
  } finally {
    running = false;
  }
}

/* ---------------- вход / выход ---------------- */

function friendlyError(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  if (/invalid login credentials/i.test(m)) return "Неверный email или пароль";
  if (/email not confirmed/i.test(m)) return "Email не подтверждён: откройте письмо от Supabase или отключите подтверждение email в настройках Supabase (см. инструкцию)";
  if (/already registered|already been registered/i.test(m)) return "Такой аккаунт уже есть — нажмите «Войти»";
  if (/password should be at least/i.test(m)) return "Пароль слишком короткий — минимум 6 символов";
  if (/relation .* does not exist|could not find the table/i.test(m)) return "В Supabase нет таблиц: выполните SQL из инструкции (шаг 3)";
  if (/bucket not found/i.test(m)) return "В Supabase нет хранилища audio: выполните SQL из инструкции (шаг 3)";
  if (/failed to fetch|network|fetch failed/i.test(m)) return "Нет связи с облаком — синхронизируем, когда появится интернет";
  return m;
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(friendlyError(error));
}

export async function signUp(email: string, password: string): Promise<"signed-in" | "confirm-email"> {
  const { data, error } = await supabase().auth.signUp({ email: email.trim(), password });
  if (error) throw new Error(friendlyError(error));
  return data.session ? "signed-in" : "confirm-email";
}

export async function signOut() {
  await supabase().auth.signOut();
}

let started = false;
/** Запускается один раз при загрузке приложения (components/SyncProvider) */
export function startSync() {
  if (started || !cloudConfigured || typeof window === "undefined") return;
  started = true;
  try {
    const last = Number(localStorage.getItem(LAST_SYNC_KEY) || 0);
    if (last) state.lastSync = last;
  } catch {
    /* ignore */
  }
  const sb = supabase();
  const apply = (session: { user: { id: string; email?: string } } | null) => {
    const prev = userId;
    userId = session?.user.id ?? null;
    if (userId) {
      setState({ status: state.status === "syncing" ? "syncing" : "idle", email: session!.user.email });
      if (prev !== userId) void syncNow();
    } else setState({ status: "signed-out", email: undefined });
  };
  sb.auth.getSession().then(({ data }) => apply(data.session));
  sb.auth.onAuthStateChange((_event, session) => apply(session));

  onDataChange((source) => source === "local" && requestSync());
  window.addEventListener("focus", () => requestSync(300));
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && requestSync(300));
  window.addEventListener("online", () => requestSync(300));
  setInterval(() => requestSync(0), 3 * 60 * 1000);
}

/* ---------------- сама синхронизация ---------------- */

const trackDir = (uid: string, id: string) => `${uid}/tracks/${id}`;
const clipPath = (uid: string, id: string) => `${uid}/clips/${id}.wav`;

function stripEntry(e: DictionaryEntry): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { clip, ...rest } = e;
  return rest as unknown as Record<string, unknown>;
}

async function pull(table: string): Promise<Map<string, Row>> {
  const { data, error } = await supabase().from(table).select("id,data,updated_at,deleted");
  if (error) throw error;
  return new Map((data as Row[]).map((r) => [r.id, { ...r, updated_at: Number(r.updated_at) }]));
}

async function push(table: string, uid: string, id: string, data: Record<string, unknown>, updatedAt: number, deleted = false) {
  const { error } = await supabase()
    .from(table)
    .upsert({ user_id: uid, id, data, updated_at: updatedAt, deleted }, { onConflict: "user_id,id" });
  if (error) throw error;
}

async function upload(path: string, blob: Blob) {
  const { error } = await supabase()
    .storage.from(AUDIO_BUCKET)
    .upload(path, blob, { upsert: true, contentType: blob.type || "application/octet-stream" });
  if (error) throw error;
}

async function runSync(uid: string) {
  const sb = supabase();
  let changed = false;

  // 1. Удаления, сделанные на этом устройстве
  for (const t of await syncStore.tombstones()) {
    const table = t.kind === "track" ? TRACKS : DICT;
    await push(table, uid, t.id, {}, t.at, true);
    const paths =
      t.kind === "track"
        ? ["original", "instrumental", "vocals"].map((k) => `${trackDir(uid, t.id)}/${k}`)
        : [clipPath(uid, t.id)];
    await sb.storage.from(AUDIO_BUCKET).remove(paths).catch(() => {});
    await syncStore.clearTombstone(t.key);
  }

  // 2. Что есть в облаке
  const [remoteTracks, remoteEntries] = await Promise.all([pull(TRACKS), pull(DICT)]);

  // 3. Треки: облако → устройство
  for (const r of remoteTracks.values()) {
    if (!isSyncable(r.id)) continue;
    const local = await syncStore.getTrack(r.id);
    const localAt = local?.updatedAt ?? 0;
    if (r.deleted) {
      if (local && localAt <= r.updated_at) {
        await syncStore.removeTrack(r.id);
        changed = true;
      }
    } else if (!local || localAt < r.updated_at) {
      await syncStore.putTrack({ ...(r.data as unknown as Track), updatedAt: r.updated_at });
      changed = true;
    }
  }

  // 4. Треки: устройство → облако (вместе с аудио, если его там ещё нет)
  const tracks = (await syncStore.allTracks()).filter((t) => isSyncable(t.id));
  let i = 0;
  for (let t of tracks) {
    i++;
    const r = remoteTracks.get(t.id);
    if (r?.deleted && (t.updatedAt ?? 0) <= r.updated_at) continue;

    if (t.mode !== "youtube") {
      const audio = await syncStore.getAudio(t.id);
      const cloud = { ...(t.cloudAudio ?? {}) };
      let uploaded = false;
      for (const kind of ["original", "instrumental", "vocals"] as const) {
        const blob = audio?.[kind];
        if (blob && !cloud[kind]) {
          setState({ progress: `Загружаем в облако: «${t.title}» (${i}/${tracks.length})` });
          const path = `${trackDir(uid, t.id)}/${kind}`;
          await upload(path, blob);
          cloud[kind] = path;
          uploaded = true;
        }
      }
      if (uploaded) {
        t = { ...t, cloudAudio: cloud, updatedAt: Date.now() };
        await syncStore.putTrack(t);
      }
    }

    if (!r || (t.updatedAt ?? 0) > r.updated_at) {
      await push(TRACKS, uid, t.id, t as unknown as Record<string, unknown>, t.updatedAt ?? Date.now());
    }
  }

  // 5. Словарь: облако → устройство
  for (const r of remoteEntries.values()) {
    const local = await syncStore.getEntry(r.id);
    const localAt = local?.updatedAt ?? 0;
    if (r.deleted) {
      if (local && localAt <= r.updated_at) {
        await syncStore.removeEntry(r.id);
        changed = true;
      }
    } else if (!local || localAt < r.updated_at) {
      await syncStore.putEntry({ ...(r.data as unknown as DictionaryEntry), clip: local?.clip, updatedAt: r.updated_at });
      changed = true;
    }
  }

  // 6. Словарь: устройство → облако (с аудио-отрывком)
  for (let e of await syncStore.allEntries()) {
    const r = remoteEntries.get(e.id);
    if (r?.deleted && (e.updatedAt ?? 0) <= r.updated_at) continue;
    if (e.clip && !e.clipPath) {
      const path = clipPath(uid, e.id);
      await upload(path, e.clip);
      e = { ...e, clipPath: path, updatedAt: Date.now() };
      await syncStore.putEntry(e);
    }
    if (!r || (e.updatedAt ?? 0) > r.updated_at) {
      await push(DICT, uid, e.id, stripEntry(e), e.updatedAt ?? Date.now());
    }
  }

  if (changed) syncStore.notify();
}

/* ---------------- ленивое скачивание аудио ---------------- */

async function download(path: string): Promise<Blob> {
  const { data, error } = await supabase().storage.from(AUDIO_BUCKET).download(path);
  if (error || !data) throw error ?? new Error("Пустой ответ хранилища");
  return data;
}

/** Аудио песни, загруженной на другом устройстве: скачиваем из облака и кешируем локально */
export async function fetchCloudAudio(track: Track): Promise<TrackAudio | null> {
  if (!cloudConfigured || !track.cloudAudio) return null;
  const entries = await Promise.all(
    (["original", "instrumental", "vocals"] as const).map(async (k) => {
      const p = track.cloudAudio?.[k];
      return [k, p ? await download(p) : undefined] as const;
    }),
  );
  const audio: TrackAudio = { id: track.id, ...Object.fromEntries(entries.filter(([, b]) => b)) };
  await syncStore.putAudio(audio);
  return audio;
}

/** Аудио-отрывок слова из словаря (скачивается при первом прослушивании на новом устройстве) */
export async function getEntryClip(e: DictionaryEntry): Promise<Blob | null> {
  if (e.clip) return e.clip;
  if (!cloudConfigured || !e.clipPath) return null;
  const blob = await download(e.clipPath);
  const local = await syncStore.getEntry(e.id);
  if (local) await syncStore.putEntry({ ...local, clip: blob });
  return blob;
}
