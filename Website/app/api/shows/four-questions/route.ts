import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { POST as createShow } from "@/app/api/shows/spec/route";
import { completeText, parseJsonObject } from "@/lib/claude";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { friendlyGenerateError, sanitizeError } from "@/lib/errors";
import { kokoroOpen } from "@/lib/kokoro";
import { machinesMayRead } from "@/lib/machine-jobs";
import {
  DESIGN_TOKENS,
  answersProblem,
  designShow,
  readAnswers,
  setupFailure,
  showFromDesign,
  whatWeChose,
  type ShowDesign,
} from "@/lib/four-questions";
import { checkShowCreation } from "@/lib/limits";
import { longestEpisode } from "@/lib/membership";
import { createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { voiceLabel } from "@/lib/voices";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_BODY = 60_000;
const limiter = createLimiter("AUTH_RATE_LIMIT");

const refuse = (error: string, status: number, more: Record<string, unknown> = {}) => NextResponse.json({ error, ...more }, { status });

function timezoneFrom(v: unknown): string | undefined {
  try {
    if (typeof v !== "string" || !v) return undefined;
    new Intl.DateTimeFormat("en-US", { timeZone: v });
    return v;
  } catch {
    return undefined;
  }
}

// Four answers in, a finished show out (docs/FOUR-QUESTIONS-CONTRACT.md).
// The page asks in two steps: `step: "plan"` works the show out and saves
// nothing, then `spec`, with whatever they changed, makes it without the AI.
// The show itself is saved by POST /api/shows/spec, so plan limits, content
// checks and duplicate names work the same whichever door it came through.
export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return refuse("Please sign in first.", 401);
  const limit = await limiter.hit(`four-questions:${caller.userId}`);
  if (!limit.ok) return NextResponse.json({ error: "That's a lot of shows at once. Try again in a minute." }, tooManyResponseInit(limit.retryAfterSeconds));

  const raw = await req.text();
  if (raw.length > MAX_BODY) return refuse("That's too long to send. Try something shorter.", 413);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return refuse("That request didn't come through right. Try again.", 400);
  }
  const planned = body.spec && typeof body.spec === "object" ? body.spec : null;
  const answers = readAnswers(body.answers);
  const problem = planned ? null : answersProblem(answers);
  if (problem) return refuse(problem, 400, { code: "about" });

  // The page sends the same request_id when it tries again, so a double tap or
  // a dropped connection finds the show that was made instead of making two.
  const id = typeof body.request_id === "string" && UUID.test(body.request_id) ? body.request_id.toLowerCase() : crypto.randomUUID();
  const mine = async () => {
    const rows = (await sql`select * from shows where id = ${id} and user_id = ${caller.userId}`) as Show[];
    return rows[0] ? NextResponse.json({ show: rows[0], already: true }) : null;
  };
  const made = await mine();
  if (made) return made;
  /** The show saved, or the save's own refusal. */
  const save = async (spec: object): Promise<Response> => {
    let res: Response;
    try {
      const headers = new Headers({ "Content-Type": "application/json" });
      const key = req.headers.get("authorization");
      if (key) headers.set("authorization", key);
      res = await createShow(new Request(req.url, { method: "POST", headers, body: JSON.stringify({ spec, id }) }));
    } catch (err) {
      // The same request got there first.
      const winner = await mine();
      if (winner) return winner;
      throw err;
    }
    return (res.status === 409 && (await mine())) || res;
  };
  if (planned) return save(planned);

  // Checked before the AI is asked, so a full account costs nothing.
  const subject = { userId: caller.userId, isOwner: caller.role === "owner" && caller.ownerApproved };
  const allowed = await checkShowCreation(sql, subject);
  if (!allowed.allowed) return refuse(allowed.reason, 403, { code: "shows" });

  // So is everything else it needs, so a paid answer is never thrown away.
  const maxMinutes = await longestEpisode(sql, subject);
  const taken = (await sql`select title from shows`) as { title: string }[];
  let design: ShowDesign;
  try {
    design = await designShow(answers, async ({ system, user }) =>
      parseJsonObject((await completeText({ system, user, maxTokens: DESIGN_TOKENS, noThinking: true })).text));
  } catch (err) {
    sanitizeError(err, "four questions");
    const owner = caller.role === "owner" && caller.ownerApproved;
    return refuse(setupFailure(friendlyGenerateError(err).message, owner), 503, { code: "busy" });
  }

  const spec = showFromDesign(design, answers, { timezone: timezoneFrom(body.timezone), taken: taken.map((t) => t.title), maxMinutes });
  if (body.step === "plan") return NextResponse.json({ plan: { spec, kokoro: await kokoroOpen(), machines: await machinesMayRead(null), chosen: whatWeChose(design, answers, spec) } });
  const res = await save(spec);
  if (res.status !== 201) return res;
  const { show } = (await res.json()) as { show: Show };
  return NextResponse.json({
    show,
    made: {
      title: spec.title,
      tagline: spec.tagline,
      about: design.target,
      minutes: spec.target_minutes,
      genre: spec.genres[0] ?? null,
      hosts: design.hosts.map((h, i) => ({ name: h.name, who: h.who, voice: spec.hosts[i].voice, voice_label: voiceLabel(spec.hosts[i].voice) })),
      ideas: design.ideas,
      chosen: whatWeChose(design, answers, spec),
    },
  }, { status: 201 });
}
