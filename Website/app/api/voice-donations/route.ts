import { sql } from "@/lib/db";
import { enqueueJob } from "@/lib/jobs";
import { tendLine } from "@/lib/machine-jobs";
import { clientIp, createLimiter } from "@/lib/rate-limit";
import { readBody } from "@/lib/read-body";
import { carryOn } from "@/lib/run-job";
import { getStorage } from "@/lib/storage";
import { DonationError, addLimits, closeReports, donationById, donationOfUser, give, letIn, makeCopy, pause, report, resume, sign, takeBack, turnDown, useVoice } from "@/lib/voice-donation";
import { donationsAre, forPerson, no, noStore, personHere, type Person } from "@/lib/voice-donation-door";
import { donorState } from "@/lib/voice-donation-state";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");
type Body = Record<string, unknown>;

/** Recordings that were waiting for a machine in this voice go on at once, with
 * a stand-in, instead of at the next minute. */
async function moveOn(): Promise<void> {
  for (const job of await tendLine(sql)) await enqueueJob(job, () => carryOn(job)).catch(() => {});
}

// What the donor may do with their own voice. There is no id to send: it is
// always the one of the person who is signed in.
async function own(who: Person, body: Body): Promise<void> {
  const store = getStorage();
  switch (body.action) {
    case "sign":
      await sign(sql, who.userId, body);
      return;
    case "copy":
      return makeCopy(sql, store, who.userId);
    case "give":
      return give(sql, who.userId, body, who.test);
  }
  const voice = await donationOfUser(sql, who.userId);
  if (!voice) throw new DonationError("You haven't given a voice.", 404);
  switch (body.action) {
    case "limits":
      return void (await addLimits(sql, voice.id, body.limits));
    case "resume":
      if (!(await resume(sql, voice.id, "donor"))) throw new DonationError("Someone at NEON has to look at it first.", 409);
      return;
    case "pause":
      await pause(sql, voice.id, "donor");
      return moveOn();
    case "take_back":
      await takeBack(sql, store, voice.id, { status: "taken_back", why: "the donor took it back" });
      return moveOn();
  }
  throw new DonationError("That isn't something this page can do.");
}

/** What NEON does with someone else's voice. */
async function check(who: Person, body: Body): Promise<void> {
  if (!who.owner) throw new DonationError("Only NEON can do that.", 403);
  const voice = await donationById(sql, String(body.id ?? ""));
  if (!voice) throw new DonationError("That voice isn't there any more.", 404);
  const done = await ({
    let_in: () => letIn(sql, voice.id),
    turn_down: () => turnDown(sql, getStorage(), voice.id, body.reason),
    // The report was nothing: it goes back to work.
    fine: async () => (voice.status === "paused" && voice.paused_by !== "donor" ? await resume(sql, voice.id, "neon") : true) && Boolean(await closeReports(sql, voice.id)),
    stop: async () => (voice.status === "paused" || (await pause(sql, voice.id, "neon"))) && Boolean(await closeReports(sql, voice.id)),
  } as Record<string, () => Promise<boolean>>)[String(body.does)]?.();
  if (!done) throw new DonationError("That changed while you were looking. Open the page again.", 409);
  await moveOn();
}

export async function GET(req: Request) {
  return forPerson(req, null, donorState);
}

export async function POST(req: Request) {
  if (!(await donationsAre())) return no(404, "Not found");
  const raw = await readBody(req, 16 * 1024);
  let body: Body;
  try {
    body = JSON.parse(new TextDecoder().decode(raw ?? new Uint8Array())) as Body;
    if (!body || typeof body !== "object") throw new Error("not an object");
  } catch {
    return no(400, "That didn't come through. Try again.");
  }
  // Anyone who hears a voice can report it, signed in or not.
  if (body.action === "report") {
    if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return no(415, "That didn't come from our page.");
    if (!(await limiter.hit(`donation-report:${clientIp(req)}`)).ok) return no(429, "That's a lot of reports at once. Try again in a minute.");
    try {
      if (await report(sql, String(body.id ?? ""), body, (await personHere())?.userId ?? null)) await moveOn();
    } catch (err) {
      if (err instanceof DonationError) return no(err.status, err.message);
      throw err;
    }
    return NextResponse.json({ ok: true }, { headers: noStore });
  }
  return forPerson(req, "application/json", async (who) => {
    if (!(await limiter.hit(`donation:${who.userId}`)).ok) throw new DonationError("That was a lot at once. Wait a minute and try again.", 429);
    if (body.action === "check") return check(who, body).then(() => null);
    if (body.action === "use") {
      const show = String(body.show ?? "");
      const [mine] = await sql`select 1 as ok from shows where id = ${show} and (user_id = ${who.userId} or (user_id is null and ${who.owner && !who.test}))`;
      if (!mine) throw new DonationError("Choose one of your own shows.", 404);
      await useVoice(sql, String(body.id ?? ""), show, Number(body.host) || 0);
      return null;
    }
    await own(who, body);
    return donorState(who);
  });
}
