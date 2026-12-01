/** Актуальный список моделей OpenRouter (публичный, без ключа); бесплатные — первыми */
export const dynamic = "force-dynamic";

interface OrModel {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
}

export async function GET() {
  try {
    const r = await fetch("https://openrouter.ai/api/v1/models", { cache: "no-store" });
    if (!r.ok) throw new Error(`OpenRouter ${r.status}`);
    const { data } = (await r.json()) as { data: OrModel[] };
    const isFree = (m: OrModel) => m.id.endsWith(":free") || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0);
    const free = data
      .filter(isFree)
      .filter((m) => !/embed|vision-only|tts|whisper|image/i.test(m.id))
      .sort((a, b) => (b.context_length ?? 0) - (a.context_length ?? 0))
      .map((m) => ({ id: m.id, name: m.name ?? m.id }));
    return Response.json({ free });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
