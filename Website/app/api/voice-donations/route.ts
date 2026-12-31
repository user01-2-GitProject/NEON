import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { enqueueJob } from "@/lib/jobs";
import { tendLine } from "@/lib/machine-jobs";
import { clientIp, createLimiter } from "@/lib/rate-limit";
import { readBody } from "@/lib/read-body";
import { carryOn } from "@/lib/run-job";
import { getStorage } from "@/lib/storage";
import { readAgain } from "@/lib/voice-donation-again";
import { DonationError, addLimits, closeReports, donationById, donationOfUser, give, letIn, makeCopy, pause, report, resume, sign, takeBack, turnDown, useVoice } from "@/lib/voice-donation";
import { donationsAre, forPerson, no, noStore, personHere, type Person } from "@/lib/voice-donation-door";
import { donorState } from "@/lib/voice-donation-state";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");
type Body = Record<string, unknown>;

/** Recordings that were waiting for a machine in this voice go on at once, with
 * a stand-in, instead of at the next minute. So do episodes made ahead in it. */
async function moveOn(): Promise<void> {
  try {
    for (const job of await tendLine(sql)) await enqueueJob(job, () => carryOn(job));
    await readAgain();
  } catch (err) {
    // The voice is stopped all the same, and the clock does this within the hour.
    sanitizeError(err, "donated voice, moving on");
  }
}

// What the donor may do with their own voice. There is no id to send: it is
// always the one of the person who is signed in.
async function own(who: Person, body: Body): Promise<void> {
  const store = getStorage();
  if (["sign", "copy", "give"].includes(String(body.action)) && (await donationsAre()) === "closing") throw new DonationError("We aren't taking new voices right now.", 403);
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
      await addLimits(sql, store, voice.id, body.limits);
      return moveOn();
    case "resume":
      if (!(await resume(sql, voice.id, "donor"))) throw new DonationError("Someone at NEON has to look at it first.", 409);
      return;
    case "pause":
      await pause(sql, store, voice.id, "donor");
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
  if (body.does === "fine" && (!voice || !["in_use", "paused"].includes(voice.status))) {
    // Reports on an episode that is out, after its voice was taken back.
    if (!who.test) await closeReports(sql, String(body.id ?? ""), body.reports);
    return;
  }
  if (!voice || (who.test && voice.user_id !== who.userId)) throw new DonationError("That voice isn't there any more.", 404);
  const done = await ({
    let_in: () => letIn(sql, voice.id),
    turn_down: () => turnDown(sql, getStorage(), voice.id, body.reason),
    // The report was nothing: it goes back to work.
    fine: async () => (voice.paused_by ? await resume(sql, voice.id, "neon") : true) && Boolean(await closeReports(sql, voice.id, body.reports)),
    stop: async () => (await pause(sql, getStorage(), voice.id, "neon")) && Boolean(await closeReports(sql, voice.id, body.reports)),
    // For a donor who wrote to us instead of pressing the button.
    end: () => takeBack(sql, getStorage(), voice.id, { status: "taken_back", why: "the donor asked NEON to take it back" }),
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
    const who = await personHere();
    if ((await donationsAre()) === "test" && !who) return no(401, "Please sign in first.");
    if (!(await limiter.hit(`donation-report:${clientIp(req)}`)).ok) return no(429, "That's a lot of reports at once. Try again in a minute.");
    // A tester has only their own voice to report.
    if (who?.test && (await donationOfUser(sql, who.userId))?.id !== body.id) return no(404, "Not found");
    try {
      if (await report(sql, getStorage(), String(body.id ?? ""), body, who?.userId ?? null)) await moveOn();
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
      if ((await donationsAre()) === "closing") throw new DonationError("Donated voices are switched off right now.", 403);
      if (!mine) throw new DonationError("Choose one of your own shows.", 404);
      if (who.test && (await donationOfUser(sql, who.userId))?.id !== body.id) throw new DonationError("That voice can't be picked right now.", 409);
      await useVoice(sql, String(body.id ?? ""), show, Number(body.host) || 0);
      return null;
    }
    await own(who, body);
    return donorState(who);
  });
}
