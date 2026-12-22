import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireStaff } from "@/lib/require-staff";
import { HIDE_TYPES, hide, muteChat, restore, type HideType } from "@/lib/staff-moderation";
import { sanitizeError } from "@/lib/errors";

export const runtime = "nodejs";

type Params = { params: Promise<{ action: string }> };

// POST /api/staff/moderation/hide|restore  { type: show|episode|cover|default_episode_cover|episode_cover|chat, id, reason }
// POST /api/staff/moderation/mute          { user_id, hours, reason }  (hours 0 lifts it)
// Every action is logged with what it replaced, so a hide can always be undone.
export async function POST(req: Request, { params }: Params) {
  const caller = await requireStaff(req);
  if (caller instanceof NextResponse) return caller;
  const { action } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!reason) return NextResponse.json({ error: "Say why, in a few words (reason)." }, { status: 400 });
  try {
    if (action === "mute") {
      const userId = typeof body?.user_id === "string" ? body.user_id : "";
      const hours = Number(body?.hours);
      if (!userId || !Number.isFinite(hours)) return NextResponse.json({ error: "Send user_id and hours." }, { status: 400 });
      await muteChat(sql, caller.userId, userId, hours, reason);
      return NextResponse.json({ ok: true });
    }
    if (action !== "hide" && action !== "restore") return NextResponse.json({ error: "Unknown action." }, { status: 404 });
    const type = body?.type as HideType;
    const id = typeof body?.id === "string" || typeof body?.id === "number" ? String(body.id) : "";
    if (!HIDE_TYPES.includes(type) || !id) {
      return NextResponse.json({ error: `Send type (${HIDE_TYPES.join(", ")}) and id.` }, { status: 400 });
    }
    const done = await (action === "hide" ? hide : restore)(sql, caller.userId, type, id, reason);
    if (!done) return NextResponse.json({ error: action === "hide" ? "We couldn't find that." : "Nothing to restore: it was never hidden." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "moderation action") }, { status: 500 });
  }
}
