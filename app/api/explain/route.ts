import { chatJson, errorResponse, langName } from "@/lib/server/llm";
import type { PhraseAnalysis } from "@/lib/types";

/** AI-разбор фразы «виртуальным носителем языка» */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      phrase: string; line: string; context?: string[]; title?: string; artist?: string; from?: string; to?: string;
    };
    const from = langName(body.from || "en");
    const to = langName(body.to || "ru");
    const system = `You are a friendly native ${from} speaker and an experienced language teacher who explains song lyrics to a learner whose native language is ${to}.
Explain not just the dictionary meaning but how real native speakers use the phrase: slang, contractions (gonna, wanna, ain't...), idioms, phrasal verbs, cultural references, and grammar that breaks textbook rules.
All explanations must be written in ${to}. Examples must be in ${from} with a ${to} translation.
Return strictly JSON with this shape:
{
  "phrase": string,                 // the analysed phrase exactly as given
  "translation": string,            // direct translation into ${to}
  "contextMeaning": string,         // what it really means in THIS song line (1-3 sentences)
  "breakdown": [{"term": string, "type": "slang"|"idiom"|"contraction"|"grammar"|"phrasal-verb"|"cultural"|"other", "explanation": string}],
  "examples": [{"text": string, "translation": string, "source": string}],   // 2-3 realistic native usages; source = where you'd hear it: "movie dialogue", "text message", "casual talk", etc. (in ${to})
  "tone": {"label": string, "explanation": string},   // emotional colouring: rude / friendly / romantic / ironic / dated / neutral... (in ${to})
  "pronunciationTip": string        // how natives actually pronounce it in fast speech / singing (in ${to}), optional
}
Only include breakdown items that are genuinely useful. Be concise and accurate; do not invent fake facts about the song.`;
    const user = [
      body.title ? `Song: "${body.title}"${body.artist ? ` by ${body.artist}` : ""}` : "",
      body.context?.length ? `Nearby lyrics:\n${body.context.join("\n")}` : "",
      `Line: "${body.line}"`,
      `Phrase to explain: "${body.phrase}"`,
    ].filter(Boolean).join("\n\n");
    const out = await chatJson<PhraseAnalysis>(req, system, user, { temperature: 0.5, maxTokens: 1500 });
    return Response.json({
      phrase: out.phrase || body.phrase,
      translation: out.translation || "",
      contextMeaning: out.contextMeaning || "",
      breakdown: Array.isArray(out.breakdown) ? out.breakdown : [],
      examples: Array.isArray(out.examples) ? out.examples.slice(0, 3) : [],
      tone: out.tone ?? { label: "", explanation: "" },
      pronunciationTip: out.pronunciationTip,
    } satisfies PhraseAnalysis);
  } catch (e) {
    return errorResponse(e);
  }
}
