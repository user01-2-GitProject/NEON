import { auth } from "@/auth";
import { currentCaller, type Caller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { available as keysCanBeSaved } from "@/lib/provider-secrets";
import { getMembershipConfig, ownKeyServices } from "@/lib/membership";
import { runsShows } from "@/lib/auth";
import { createLimiter } from "@/lib/rate-limit";
import { checkVoiceKey, isProvider, myVoices, type providers, parseVoiceCode, saveMyVoices, saveVoiceKey, voiceKeyStatus } from "@/lib/personal-voice-keys";

const limiter = createLimiter("AUTH_RATE_LIMIT");
const NAMES = { openai: "OpenAI", assemblyai: "AssemblyAI", elevenlabs: "ElevenLabs", fish: "Fish Audio" };

/** Saves a key once its service says it is a real one. Answers what went wrong,
 * in words that never hold the key, or null. */
async function addKey(caller: Caller, provider: (typeof providers)[number], key: string): Promise<Response | null> {
  const no = (error: string, status: number) => Response.json({ error }, { status });
  const name = NAMES[provider];
  const config = await getMembershipConfig();
  if (config.live && !runsShows(caller) && !ownKeyServices(config).includes(provider)) return no(`Keys from ${name} can't be used on NEON yet.`, 409);
  if (!keysCanBeSaved()) return no("Keys can't be saved right now. Nothing was kept.", 503);
  if (!(await limiter.hit(`voice-key:${caller.userId}`)).ok) return no("Too many tries. Wait a minute.", 429);
  const known = await checkVoiceKey(provider, key);
  if (known === "bad") return no(`${name} doesn't know that key. Copy the whole key and paste it again.`, 400);
  if (known === "unsure") return no(`We couldn't check that key with ${name} just now, so it wasn't saved. Try again in a minute.`, 502);
  await saveVoiceKey(caller.userId, provider, key);
  return null;
}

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
      const wrong = parsed.key ? await addKey(caller, parsed.provider, parsed.key) : null;
      if (wrong) return wrong;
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
      return Response.json({ error: "That doesn't look like a key. Copy the whole key and paste it again." }, { status: 400 });
    else if (body.key === null) await saveVoiceKey(caller.userId, body.provider, null);
    else {
      const wrong = await addKey(caller, body.provider, body.key);
      if (wrong) return wrong;
    }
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
