import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { isProvider, myVoices, parseVoiceCode, saveMyVoices, saveVoiceKey, voiceKeyStatus } from "@/lib/personal-voice-keys";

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
    if (typeof body?.code === "string" && body.code.length <= 20000) {
      const parsed = parseVoiceCode(body.code);
      if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
      if (parsed.key) await saveVoiceKey(caller.userId, parsed.provider, parsed.key);
      const id = `${parsed.provider}:${parsed.voice}`;
      const label = (typeof body.name === "string" && body.name.trim().slice(0, 80)) || parsed.voice;
      const voices = (await myVoices(caller.userId)).filter((v) => v.id !== id);
      await saveMyVoices(caller.userId, [...voices, { id, label }]);
    } else if (typeof body?.renameVoice === "string" && typeof body.label === "string" && body.label.trim()) {
      const label = body.label.trim().slice(0, 80);
      await saveMyVoices(caller.userId, (await myVoices(caller.userId)).map((v) => (v.id === body.renameVoice ? { ...v, label } : v)));
    } else if (typeof body?.removeVoice === "string") {
      await saveMyVoices(caller.userId, (await myVoices(caller.userId)).filter((v) => v.id !== body.removeVoice));
    } else if (
      !isProvider(body?.provider) ||
      (body.key !== null && (typeof body.key !== "string" || !/^[!-~]{8,4096}$/.test(body.key)))
    )
      return new Response(null, { status: 400 });
    await saveVoiceKey(caller.userId, body.provider, body.key);
  }
  const [status, voices] = await Promise.all([voiceKeyStatus(caller.userId), myVoices(caller.userId)]);
  return Response.json({ ...status, voices }, {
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
