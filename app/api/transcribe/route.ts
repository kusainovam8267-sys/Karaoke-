import { errorResponse, LlmError } from "@/lib/server/llm";

/**
 * Распознавание текста с тайм-кодами через OpenAI Whisper.
 * Лучше всего работает на изолированной дорожке вокала.
 * Лимит OpenAI — 25 МБ на файл.
 */
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new LlmError("Whisper не настроен: задайте OPENAI_API_KEY", 503);
    const form = await req.formData();
    const file = form.get("file");
    const language = String(form.get("language") || "");
    if (!(file instanceof Blob)) return Response.json({ error: "file required" }, { status: 400 });
    if (file.size > 25 * 1024 * 1024) throw new LlmError("Файл больше 25 МБ — сожмите его в MP3", 413);

    const out = new FormData();
    out.append("file", file, (file as File).name || "audio.mp3");
    out.append("model", "whisper-1");
    out.append("response_format", "verbose_json");
    out.append("timestamp_granularities[]", "segment");
    if (language) out.append("language", language);

    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: out,
    });
    if (!r.ok) throw new LlmError(`Whisper ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const data = (await r.json()) as { segments?: { start: number; end: number; text: string }[] };
    const lines = (data.segments ?? [])
      .map((s) => ({ time: s.start, end: s.end, text: s.text.trim() }))
      .filter((s) => s.text);
    return Response.json({ lines });
  } catch (e) {
    return errorResponse(e);
  }
}
