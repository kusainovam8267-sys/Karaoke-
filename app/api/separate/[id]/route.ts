import { errorResponse, LlmError } from "@/lib/server/llm";

export const dynamic = "force-dynamic";

/** Разные версии Demucs на Replicate отдают стемы под разными ключами — нормализуем */
function pickStems(output: unknown): { vocals?: string; instrumental?: string } {
  const res: { vocals?: string; instrumental?: string } = {};
  const entries: [string, string][] = [];
  if (output && typeof output === "object" && !Array.isArray(output)) {
    for (const [k, v] of Object.entries(output as Record<string, unknown>)) if (typeof v === "string") entries.push([k.toLowerCase(), v]);
  } else if (Array.isArray(output)) {
    for (const v of output) if (typeof v === "string") entries.push([v.toLowerCase().split("/").pop() || "", v]);
  }
  for (const [k, v] of entries) {
    if (/no_vocals|novocals|instrumental|accompaniment/.test(k)) res.instrumental = v;
    else if (/vocals/.test(k)) res.vocals = v;
  }
  if (!res.instrumental) {
    const other = entries.find(([k]) => /other/.test(k));
    if (other && entries.length === 2) res.instrumental = other[1];
  }
  return res;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token) throw new LlmError("Разделение не настроено", 503);
    const { id } = await params;
    if (!/^[\w-]+$/.test(id)) return Response.json({ error: "bad id" }, { status: 400 });
    const r = await fetch(`https://api.replicate.com/v1/predictions/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!r.ok) throw new LlmError(`Replicate ${r.status}`);
    const p = (await r.json()) as { status: string; output?: unknown; error?: string };
    return Response.json({ status: p.status, error: p.error, stems: p.status === "succeeded" ? pickStems(p.output) : undefined });
  } catch (e) {
    return errorResponse(e);
  }
}
