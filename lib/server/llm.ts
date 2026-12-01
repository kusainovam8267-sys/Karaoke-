import "server-only";

export const LANG_NAMES: Record<string, string> = {
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese",
  ko: "Korean", ja: "Japanese", zh: "Chinese", tr: "Turkish", ru: "Russian", uk: "Ukrainian", kk: "Kazakh",
};
export const langName = (code: string) => LANG_NAMES[code] ?? code;

export function llmConfig(req: Request) {
  const key = req.headers.get("x-openrouter-key") || process.env.OPENROUTER_API_KEY || "";
  const model = req.headers.get("x-openrouter-model") || process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini";
  return { key, model };
}

export class LlmError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

/** Запрос к OpenRouter (OpenAI-совместимый chat completions), ожидаем JSON-ответ */
export async function chatJson<T>(
  req: Request,
  system: string,
  user: string,
  opts: { temperature?: number; maxTokens?: number } = {},
): Promise<T> {
  const { key, model } = llmConfig(req);
  if (!key) throw new LlmError("AI не настроен: задайте OPENROUTER_API_KEY или личный ключ в настройках", 503);
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "X-Title": "LyriLingo",
    },
    body: JSON.stringify({
      model,
      temperature: opts.temperature ?? 0.4,
      max_tokens: opts.maxTokens ?? 2000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new LlmError(friendlyOpenRouterError(res.status, text, model), res.status);
  }
  const data = await res.json();
  const content: string = data?.choices?.[0]?.message?.content ?? "";
  return parseJsonLoose<T>(content);
}

export function parseJsonLoose<T>(s: string): T {
  const cleaned = s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T;
    throw new LlmError("Модель вернула не-JSON ответ");
  }
}

export function errorResponse(e: unknown) {
  const status = e instanceof LlmError ? e.status : 500;
  const message = e instanceof Error ? e.message : String(e);
  return Response.json({ error: message }, { status });
}

/** Понятные сообщения вместо сырого JSON от OpenRouter */
export function friendlyOpenRouterError(status: number, body: string, model: string): string {
  let msg = "";
  try {
    msg = JSON.parse(body)?.error?.message ?? "";
  } catch {
    msg = body.slice(0, 200);
  }
  switch (status) {
    case 401:
      return "Ключ OpenRouter неверный или отозван. Проверьте его в настройках.";
    case 402:
      return `На счёте OpenRouter нет кредитов для модели ${model}. Пополните баланс на openrouter.ai/settings/credits или выберите в настройках бесплатную модель (с окончанием «:free»).`;
    case 403:
      return `OpenRouter отклонил запрос (модерация или ограничения ключа): ${msg}`;
    case 404:
      return `Модель «${model}» не найдена на OpenRouter. Проверьте название в настройках.`;
    case 429:
      return "Слишком много запросов к OpenRouter (у бесплатных моделей строгий лимит). Подождите минуту и нажмите «Повторить».";
    default:
      return `OpenRouter ${status}: ${msg || "ошибка сервиса"}`;
  }
}
