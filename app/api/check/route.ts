import { chatJson, errorResponse, llmConfig } from "@/lib/server/llm";

/** Пробный мини-запрос к OpenRouter: проверяет ключ, баланс и модель */
export async function POST(req: Request) {
  try {
    const out = await chatJson<{ ok?: boolean }>(req, 'Reply with JSON {"ok": true}.', "ping", { maxTokens: 20, temperature: 0 });
    return Response.json({ ok: out.ok ?? true, model: llmConfig(req).model });
  } catch (e) {
    return errorResponse(e);
  }
}
