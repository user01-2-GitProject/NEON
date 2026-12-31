// Who may use voice donations, and whether they are there at all.
//
// VOICE_DONATIONS isn't set on the live website: every page and route answers
// "not found". "test" is for previews: only someone with a test link gets in,
// as a made-up member, and never on the live address, whatever the setting says.
// "on" will be everyone who is signed in. "closing" is how to switch it off once
// people have given voices: nothing new, but everyone can still take theirs back.
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { tokenHash } from "@/lib/api-tokens";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { DonationError } from "@/lib/voice-donation";

export const TEST_COOKIE = "neon_donation_test";
const LIVE = /(^|\.)needlesslyengineeredonlinenetwork\.com(:\d+)?$/i;

export interface Person {
  userId: string;
  /** May listen to voices and let them in. A tester does both, for their own voice only. */
  owner: boolean;
  test: boolean;
}

export async function donationsAre(): Promise<"on" | "closing" | "test" | null> {
  const set = process.env.VOICE_DONATIONS;
  if (set === "on" || set === "closing") return set;
  if (set !== "test") return null;
  return LIVE.test((await headers()).get("host") ?? "") ? null : "test";
}

/** The member a test link is for. Their names start with "donation-test". */
export async function testerFor(key: string | undefined): Promise<string | null> {
  if (!key || !/^[0-9a-f]{48}$/.test(key)) return null;
  const [row] = (await sql`
    select u.id from app_settings s join users u on s.key = 'donation_test_key:' || u.id
    where s.key glob 'donation_test_key:donation-test*' and s.value = ${await tokenHash(key)}
  `) as { id: string }[];
  return row?.id ?? null;
}

export async function personHere(): Promise<Person | null> {
  const mode = await donationsAre();
  if (mode === "test") {
    const userId = await testerFor((await cookies()).get(TEST_COOKIE)?.value);
    return userId ? { userId, owner: true, test: true } : null;
  }
  if (!mode) return null;
  // A browser session only: an app key can't sign for a person.
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  return caller && { userId: caller.userId, owner: caller.role === "owner" && caller.ownerApproved, test: false };
}

export const noStore = { "Cache-Control": "private, no-store" };
export const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: noStore });

/** Runs a route for the person at the door. Another website can't make their
 * browser do any of it: it can't send these content types without asking. */
export async function forPerson(req: Request, type: string | null, run: (who: Person) => Promise<unknown>): Promise<Response> {
  if (!(await donationsAre())) return no(404, "Not found");
  const who = await personHere();
  if (!who) return no(401, "Please sign in first.");
  if (type && !(req.headers.get("content-type") ?? "").toLowerCase().startsWith(type)) return no(415, "That didn't come from our page.");
  try {
    const answer = await run(who);
    return answer instanceof Response ? answer : NextResponse.json(answer ?? { ok: true }, { headers: noStore });
  } catch (err) {
    if (err instanceof DonationError) return no(err.status, err.message);
    return no(500, sanitizeError(err, "voice donation"));
  }
}
