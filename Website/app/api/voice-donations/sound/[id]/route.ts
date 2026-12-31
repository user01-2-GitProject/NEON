import { sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { donationById, soundOf } from "@/lib/voice-donation";
import { forPerson, no, noStore } from "@/lib/voice-donation-door";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?of=copy: the computer copy reading its sample. The donor, NEON, and any
// member while the voice can be picked. ?of=recording: what the donor read, for
// the donor's and NEON's ears only. One tester never hears another.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return forPerson(req, null, async (who) => {
    const voice = await donationById(sql, (await params).id);
    const near = voice && (voice.user_id === who.userId || (who.owner && !who.test));
    const of = new URL(req.url).searchParams.get("of") === "recording" ? "recording" : "copy";
    if (!voice || !(near || (of === "copy" && voice.status === "in_use" && !who.test))) return no(404, "Not found");
    const sound = await soundOf(getStorage(), voice, of);
    if (!sound) return no(404, "Not found");
    return new Response(new Uint8Array(sound.bytes), { headers: { ...noStore, "Content-Type": sound.type, "Content-Length": String(sound.bytes.length) } });
  });
}
