import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { isProvider, saveVoiceKey, voiceKeyStatus } from "@/lib/personal-voice-keys";

async function handle(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  if (!caller) return new Response(null, { status: 401 });
  if (req.method === "PUT") {
    const url = new URL(req.url);
    if (
      (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) ||
      (req.headers.has("origin") && req.headers.get("origin") !== url.origin) ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return new Response(null, { status: 403 });
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      return new Response(null, { status: 415 });
    const body = await req.json().catch(() => null);
    if (
      !isProvider(body?.provider) ||
      (body.key !== null && (typeof body.key !== "string" || !/^[!-~]{8,4096}$/.test(body.key)))
    )
      return new Response(null, { status: 400 });
    await saveVoiceKey(caller.userId, body.provider, body.key);
  }
  return Response.json(await voiceKeyStatus(caller.userId), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
async function request(req: Request) {
  try {
    return await handle(req);
  } catch {
    return new Response(null, { status: 503 });
  }
}
export { request as GET, request as PUT };
