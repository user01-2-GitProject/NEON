import { NextResponse } from "next/server";
import { requireCaller } from "@/lib/require-caller";
import { sql } from "@/lib/db";
import {
  approveCorrection,
  findCouncilEpisode,
  parseStoredFactCheck,
  publishIfReady,
  saveCouncilFactCheck,
} from "@/lib/council";
import { startAudio } from "@/lib/start-audio";
import { mergeCouncilResult, overrideScriptGrade, validateCouncilSubmission } from "@/lib/fact-check";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// Agent-facing: the Lead submits one council result per pending episode. The
// route owns the verdict rule (validateCouncilSubmission recomputes it), the
// grade and the durable write; callers cannot hand us a pre-baked pass.
export async function POST(req: Request, { params }: Params) {
  const authHeader = req.headers.get("authorization") || "";
  if (!/^Bearer npt_[0-9a-f]{64}$/i.test(authHeader)) {
    return NextResponse.json({ error: "Use a NEON agent token." }, { status: 401 });
  }
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  const { id } = await params;
  const episode = await findCouncilEpisode(sql, id, caller.userId);
  if (!episode || !episode.run_id) {
    return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  if (episode.pending_correction && body?.correction !== episode.pending_correction) {
    return NextResponse.json({ error: "The script was corrected. Fetch the current council item and check it again." }, { status: 409 });
  }
  if (body?.correction && body.correction !== episode.pending_correction) {
    return NextResponse.json({ error: "That correction is no longer pending." }, { status: 409 });
  }
  const checked = validateCouncilSubmission(body);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });

  const stored = parseStoredFactCheck(episode.fact_check);
  const baseline = episode.pending_correction && stored ? { ...stored, notes: [], decider: undefined } : stored;
  const merged = mergeCouncilResult(baseline, checked.value, new Date());
  if (episode.pending_correction && stored?.corrected) merged.corrected = stored.corrected;
  await saveCouncilFactCheck(sql, episode.run_id, episode.show_id, merged);
  if (episode.pending_correction) await approveCorrection(sql, episode, merged);
  const published = await publishIfReady(sql, {
    episodeId: episode.episode_id,
    showId: episode.show_id,
    status: episode.status,
    audioUrl: episode.audio_url,
    optedIn: episode.fact_check_council === true,
    runId: episode.run_id,
    verdict: checked.value.verdict,
  });

  // A script that just passed and was never read aloud gets its audio now.
  if (!published && (!episode.audio_url || episode.pending_correction)) await startAudio(episode.episode_id, episode.run_id);

  return NextResponse.json({ ok: true, fact_check: merged, published });
}

export async function PATCH(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const { id } = await params;
  const episode = await findCouncilEpisode(sql, id, caller.userId);
  if (!episode || !episode.run_id) return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  const body = await req.json().catch(() => null) as { score?: unknown; notes?: unknown } | null;
  if (!body || !["A", "B", "C", "D", "F"].includes(String(body.score)) || typeof body.notes !== "string" || !body.notes.trim() || body.notes.length > 1000) {
    return NextResponse.json({ error: "Choose a grade and enter notes up to 1000 characters." }, { status: 400 });
  }
  const factCheck = parseStoredFactCheck(episode.fact_check);
  if (!factCheck?.grade) return NextResponse.json({ error: "This episode has no council grade to override." }, { status: 409 });
  const updated = { ...factCheck, grade: overrideScriptGrade(factCheck.grade, body.score as "A" | "B" | "C" | "D" | "F", body.notes) };
  await saveCouncilFactCheck(sql, episode.run_id, episode.show_id, updated);
  return NextResponse.json({ ok: true, grade: updated.grade });
}
