import { errorResponse, LlmError } from "@/lib/server/llm";

/**
 * Запуск разделения трека на вокал и минус через Demucs на Replicate.
 * 1) загружаем файл в Replicate Files API, 2) создаём prediction, 3) клиент опрашивает /api/separate/[id].
 */
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token) throw new LlmError("Разделение не настроено: задайте REPLICATE_API_TOKEN", 503);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) return Response.json({ error: "file required" }, { status: 400 });

    const up = new FormData();
    up.append("content", file, (file as File).name || "track.mp3");
    const ur = await fetch("https://api.replicate.com/v1/files", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: up,
    });
    if (!ur.ok) throw new LlmError(`Replicate upload ${ur.status}: ${(await ur.text()).slice(0, 300)}`);
    const uploaded = (await ur.json()) as { urls: { get: string } };

    const model = process.env.REPLICATE_DEMUCS_MODEL || "ryan5453/demucs";
    const version = process.env.REPLICATE_DEMUCS_VERSION;
    const input = { audio: uploaded.urls.get, stem: "vocals", two_stems: "vocals", output_format: "mp3" };
    const url = version
      ? "https://api.replicate.com/v1/predictions"
      : `https://api.replicate.com/v1/models/${model}/predictions`;
    const pr = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(version ? { version, input } : { input }),
    });
    if (!pr.ok) throw new LlmError(`Replicate ${pr.status}: ${(await pr.text()).slice(0, 300)}`);
    const pred = (await pr.json()) as { id: string; status: string };
    return Response.json({ id: pred.id, status: pred.status });
  } catch (e) {
    return errorResponse(e);
  }
}
