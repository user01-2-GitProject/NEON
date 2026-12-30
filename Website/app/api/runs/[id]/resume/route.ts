import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { startCloneRender } from "@/lib/clone-render";
import { missingPieces, planPieces } from "@/lib/episode-pieces";
import { agreedCents, creditFor, liveMemberships, quoteFor } from "@/lib/membership";
import { applyPronunciations } from "@/lib/pronounce";
import { requireCaller } from "@/lib/require-caller";
import type { TtsHost } from "@/lib/tts";
import type { Pronunciation } from "@/lib/types";
import { creditState, creditToSpend, paidFor, spentOn } from "@/lib/voice-credit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Carries on with a member's episode whose recording stopped, for example when
// the voice credit ran out. What was recorded is kept. The price is exact now:
// the script is written. (docs/MEMBERSHIP-CONTRACT.md, section 4)
export async function POST(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const config = await liveMemberships();
  const { id } = await params;
  const [run] = config ? ((await sql`
    select r.status, r.episode_id, s.id as show_id, s.voice_id, s.hosts, e.script, g.kind, g.voice_minutes
    from runs r join shows s on s.id = r.show_id
      join episodes e on e.id = r.episode_id and e.status = 'draft' and e.audio_url is null
      join generation_charges g on g.run_id = r.id
    where r.id = ${id} and s.user_id = ${caller.userId} and g.user_id = ${caller.userId}
      and (r.status = 'running' or (r.status = 'failed' and r.tts_provider = 'queued'))
  `) as { status: string; episode_id: string; show_id: string; voice_id: string | null; hosts: TtsHost[] | null; script: string; kind: string; voice_minutes: number }[]) : [];
  if (!config || !run) return NextResponse.json({ error: "There is no stopped recording to finish here." }, { status: 404 });
  if (run.status === "running") return NextResponse.json({ runId: id, state: "making", already: true }, { status: 202 });

  const words = (await sql`select * from show_pronunciations where show_id = ${run.show_id} order by created_at asc`) as Pronunciation[];
  const left = await missingPieces(id, await planPieces(applyPronunciations(run.script, words), run.voice_id, run.hosts));
  const clonesInPlan = run.kind === "premium" && config.premiumOpen && config.voicesOpen && Number(run.voice_minutes) > 0;
  const micros = (await creditFor(left, caller.userId, clonesInPlan, config)) - (await paidFor(sql, id, left.map((p) => p.id)));
  if (micros > 0) {
    const credit = await creditState(sql, caller.userId);
    const agreed = agreedCents(await req.json().catch(() => null));
    const quote = quoteFor({ about: micros, most: micros }, credit);
    if (agreed === null || quote.most_cents > agreed) return NextResponse.json({ code: "voice_credit", error: "The rest of this episode is paid from your voice credit. Check the price first.", quote }, { status: 402 });
    if (micros > creditToSpend(credit)) return NextResponse.json({ code: "credit_low", error: "There isn't enough voice credit to finish this episode, or it would go over your monthly limit.", quote }, { status: 402 });
    await sql`update generation_charges set voice_credit = ${(await spentOn(sql, id)) + micros} where run_id = ${id} and user_id = ${caller.userId}`;
  }
  const started = await startCloneRender(run.episode_id, id);
  return NextResponse.json({ runId: id, state: "making", ...(started ? {} : { already: true }) }, { status: 202 });
}
