/** Прокси для скачивания стемов с CDN Replicate (обходит CORS) */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get("url") || "";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return Response.json({ error: "bad url" }, { status: 400 });
  }
  if (parsed.protocol !== "https:" || !/(^|\.)replicate\.(delivery|com)$/.test(parsed.hostname)) {
    return Response.json({ error: "host not allowed" }, { status: 400 });
  }
  const r = await fetch(parsed, { cache: "no-store" });
  if (!r.ok || !r.body) return Response.json({ error: `fetch ${r.status}` }, { status: 502 });
  return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") || "audio/mpeg" } });
}
