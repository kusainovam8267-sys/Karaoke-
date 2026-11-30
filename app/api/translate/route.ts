import { chatJson, errorResponse, langName } from "@/lib/server/llm";

/** Литературный перевод строк песни пачкой (сохраняя порядок и количество строк) */
export async function POST(req: Request) {
  try {
    const { lines, from = "en", to = "ru", title = "", artist = "" } = (await req.json()) as {
      lines: string[]; from?: string; to?: string; title?: string; artist?: string;
    };
    if (!Array.isArray(lines) || !lines.length) return Response.json({ translations: [] });
    const capped = lines.slice(0, 200).map((l) => String(l).slice(0, 300));
    const system =
      `You are a professional song translator. Translate song lyrics from ${langName(from)} into natural, literary ${langName(to)}. ` +
      `Convey the meaning, slang and emotion the way a native ${langName(to)} speaker would say it, not word-for-word. ` +
      `Return strictly JSON: {"translations": string[]} with exactly the same number of items as input lines, in the same order. ` +
      `Do not merge or split lines. Keep empty strings for empty lines.`;
    const user = `Song: "${title}" by ${artist || "unknown"}\nLines (JSON array, ${capped.length} items):\n${JSON.stringify(capped)}`;
    const out = await chatJson<{ translations: string[] }>(req, system, user, { temperature: 0.3, maxTokens: 6000 });
    const tr = Array.isArray(out.translations) ? out.translations : [];
    return Response.json({ translations: capped.map((_, i) => String(tr[i] ?? "")) });
  } catch (e) {
    return errorResponse(e);
  }
}
