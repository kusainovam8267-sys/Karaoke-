"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/** Облачная синхронизация включается, только если в Vercel заданы ключи Supabase */
export const cloudConfigured = !!(URL && KEY);

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!cloudConfigured) throw new Error("Supabase не настроен");
  if (!client) {
    client = createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "lyrilingo.auth" },
    });
  }
  return client;
}

export const AUDIO_BUCKET = "audio";
