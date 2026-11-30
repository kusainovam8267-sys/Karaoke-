/**
 * Поиск текста с тайм-кодами в открытой базе LRCLIB (https://lrclib.net).
 * Сначала точное совпадение по исполнителю/названию/длительности, затем полнотекстовый поиск.
 */
export const dynamic = "force-dynamic";

interface LrclibItem {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const UA = "LyriLingo/0.1 (language-learning karaoke)";

async function lrclib(path: string): Promise<unknown> {
  const r = await fetch(`https://lrclib.net/api/${path}`, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`LRCLIB ${r.status}`);
  return r.json();
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const artist = (u.searchParams.get("artist") || "").trim();
  const title = (u.searchParams.get("title") || "").trim();
  const duration = Number(u.searchParams.get("duration") || 0);
  if (!title) return Response.json({ error: "title required" }, { status: 400 });

  try {
    const candidates: LrclibItem[] = [];
    if (artist) {
      const q = new URLSearchParams({ artist_name: artist, track_name: title });
      if (duration > 0) q.set("duration", String(Math.round(duration)));
      const exact = (await lrclib(`get?${q}`)) as LrclibItem | null;
      if (exact) candidates.push(exact);
    }
    if (!candidates.some((c) => c.syncedLyrics)) {
      const q = new URLSearchParams(artist ? { track_name: title, artist_name: artist } : { q: title });
      let found = ((await lrclib(`search?${q}`)) as LrclibItem[] | null) ?? [];
      if (!found.length && artist) found = ((await lrclib(`search?${new URLSearchParams({ q: `${artist} ${title}` })}`)) as LrclibItem[] | null) ?? [];
      candidates.push(...found);
    }
    const score = (c: LrclibItem) =>
      (c.syncedLyrics ? 100 : c.plainLyrics ? 10 : 0) -
      (duration && c.duration ? Math.min(50, Math.abs(c.duration - duration)) : 0);
    candidates.sort((a, b) => score(b) - score(a));
    const best = candidates.find((c) => c.syncedLyrics || c.plainLyrics);
    if (!best) return Response.json({ found: false });
    return Response.json({
      found: true,
      synced: !!best.syncedLyrics,
      lrc: best.syncedLyrics || null,
      plain: best.plainLyrics || null,
      artist: best.artistName,
      title: best.trackName,
      duration: best.duration,
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
