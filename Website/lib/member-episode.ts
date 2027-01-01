// "Create next episode" for a member, once memberships are on
// (docs/MEMBERSHIP-CONTRACT.md, section 3).
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { makingRun, pumpFreeQueue, startWith } from "@/lib/free-queue";
import { enqueueJob, type Job } from "@/lib/jobs";
import { agreedCents, memberState, planVoices, refuseClone, refuseEpisode, takeEpisode, voiceNeed, type Refusal } from "@/lib/membership";
import type { EpisodeKind, MembershipConfig } from "@/lib/membership-plans";
import { runJob } from "@/lib/run-job";
import { captureServerException } from "@/sentry.server.config";

/** A refusal the way pages get it. */
export const refused = ({ status, ...rest }: Refusal) => NextResponse.json(rest, { status });

async function answer(runId: string, config: MembershipConfig, already = false) {
  const run = await makingRun(sql, runId, config);
  return NextResponse.json(
    { runId, kind: run?.kind ?? "standard", state: run?.state ?? "making", position: run?.position ?? null, ...(already ? { already: true } : {}) },
    { status: 202 },
  );
}

const underWay = async (showId: string) =>
  ((await sql`
    select id from runs where show_id = ${showId} and status in ('queued', 'running') and scheduled_for is null
    order by started_at desc limit 1
  `) as { id: string }[])[0]?.id;

/** The caller has been checked: this is their show and they are a member. */
export async function makeMemberEpisode(req: Request, showId: string, userId: string, config: MembershipConfig): Promise<Response> {
  const active = await underWay(showId);
  if (active) return answer(active, config, true);

  const body = (await req.json().catch(() => null)) as { kind?: unknown } | null;
  if (body?.kind !== undefined && body.kind !== "standard" && body.kind !== "premium") {
    return NextResponse.json({ error: "Pick a standard or a premium episode." }, { status: 400 });
  }
  const kind: EpisodeKind = body?.kind === "premium" ? "premium" : "standard";

  const [show] = (await sql`select target_minutes, voice_id, hosts from shows where id = ${showId}`) as {
    target_minutes: number; voice_id: string | null; hosts: { voice?: string }[] | null;
  }[];
  if (!show) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  const state = await memberState(sql, userId, config);
  const minutes = Math.min(show.target_minutes, state.rules.maxMinutes);

  const refusal = refuseEpisode(state, kind, minutes, showId);
  if (refusal) return refused(refusal);
  // The member said yes to the price they were shown (`quote`).
  const voices = await planVoices(sql, state, { userId, kind, minutes, need: await voiceNeed(show, userId, config), agreedCents: agreedCents(body) });
  if ("refusal" in voices) return refused(voices.refusal);

  const runId = await takeEpisode(sql, state, { userId, showId, kind, minutes, ...voices });
  if (!runId) {
    // Someone was faster: this person, in another tab or on their phone.
    const other = await underWay(showId);
    if (other) return answer(other, config, true);
    const later = await memberState(sql, userId, config);
    const now = refuseEpisode(later, kind, minutes, showId) ?? (voices.voiceMinutes ? refuseClone(later, kind, minutes) : null);
    return now ? refused(now) : NextResponse.json({ error: "Couldn't start that episode. Try again." }, { status: 503 });
  }
  if (kind === "standard") {
    // It has its place either way; the line is looked at every minute.
    await pumpFreeQueue(sql, startWith(enqueueJob, runJob)).catch((err) => captureServerException(err, "free queue"));
  } else {
    const job: Job = { kind: "generate", runId, args: [showId, "external", undefined, undefined, runId], finishAudio: true };
    try {
      await enqueueJob(job, () => runJob(job));
    } catch (err) {
      captureServerException(err, "start premium episode");
      await sql`update runs set status = 'failed', error = 'It couldn''t be started.', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${runId}`;
      return NextResponse.json({ error: "Couldn't start that episode. Try again." }, { status: 503 });
    }
  }
  return answer(runId, config);
}
