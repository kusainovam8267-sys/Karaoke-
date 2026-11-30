import type { ServerStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export function GET() {
  const status: ServerStatus = {
    llm: !!process.env.OPENROUTER_API_KEY,
    llmModel: process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini",
    whisper: !!process.env.OPENAI_API_KEY,
    separation: !!process.env.REPLICATE_API_TOKEN,
  };
  return Response.json(status);
}
