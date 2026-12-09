import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import {
  fishUserKeySetting,
  getSettings,
  maskSecret,
  setSettings,
  ttsConfigFrom,
} from "@/lib/settings";
import { FISH_GET_KEY_URL } from "@/lib/voices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Your own Fish Audio key. Fish voices normally speak with the site's key;
// when the owner turns on bring-your-own-key mode (Settings → Voice), each
// user needs their own key saved here before Fish voices can speak for them.
// The key itself is never returned — only whether one is set and a hint.
async function view(userId: string) {
  const s = await getSettings();
  const cfg = ttsConfigFrom(s, process.env);
  const own = s[fishUserKeySetting(userId)] || null;
  return {
    byok_required: cfg.fishByokRequired,
    key_set: Boolean(own),
    key_hint: maskSecret(own),
    get_key_url: FISH_GET_KEY_URL,
  };
}

const json = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  return json(await view(caller.userId));
}

export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  }
  const setting = fishUserKeySetting(caller.userId);
  if (body.clear_fish_api_key === true) {
    await setSettings({ [setting]: null });
  } else if (typeof body.fish_api_key === "string" && body.fish_api_key.trim() !== "") {
    const key = body.fish_api_key.trim();
    if (key.length > 300 || /\s/.test(key)) {
      return NextResponse.json(
        { error: "That doesn't look like a Fish Audio key. Copy the whole key from Fish Audio and paste it again." },
        { status: 400 },
      );
    }
    await setSettings({ [setting]: key });
  } else {
    return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  }
  return json(await view(caller.userId));
}
