import { sql } from "@/lib/db";
import { createLimiter } from "@/lib/rate-limit";
import { readBody } from "@/lib/read-body";
import { getStorage } from "@/lib/storage";
import { DonationError, saveLine } from "@/lib/voice-donation";
import { donationsAre, forPerson } from "@/lib/voice-donation-door";
import { wordsIn } from "@/lib/voice-donation-listen";
import { LINE_MAX_BYTES } from "@/lib/voice-donation-wav";

export const runtime = "nodejs";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// POST the wav of one line (?n=0 to 3), recorded live on /voices/donate.
export async function POST(req: Request) {
  return forPerson(req, "audio/wav", async (who) => {
    if ((await donationsAre()) === "closing") throw new DonationError("We aren't taking new voices right now.", 403);
    if (!(await limiter.hit(`donation-line:${who.userId}`)).ok) throw new DonationError("That was a lot of tries. Take a breath, and try again in a minute.", 429);
    const asked = new URL(req.url).searchParams;
    const n = Number(asked.get("n"));
    if (!Number.isInteger(n) || n < 0) throw new DonationError("Which line was that?");
    // A test copy's made-up hum has no words to hear, so it is kept as unchecked.
    const hum = who.test && asked.get("sound") === "test";
    await saveLine(sql, getStorage(), who.userId, n, await readBody(req, LINE_MAX_BYTES), hum ? async () => null : wordsIn);
    return null;
  });
}
