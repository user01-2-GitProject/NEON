// What the donor's page shows, and nothing more about them than that.
import { sql } from "@/lib/db";
import { copyState, donationOfUser, heardFrom, usesOf, type CopyState, type DonationStatus, type Use } from "@/lib/voice-donation";
import type { Person } from "@/lib/voice-donation-door";

export interface DonorState {
  test: boolean;
  voice: null | {
    id: string;
    status: DonationStatus;
    credit: string | null;
    limits: string[];
    lines: { text: string; done: boolean }[];
    copy: CopyState;
    paused_by: string | null;
    why: string | null;
    uses: Use[];
  };
}

export async function donorState(who: Person): Promise<DonorState> {
  await heardFrom(sql, who.userId);
  const d = await donationOfUser(sql, who.userId);
  return {
    test: who.test,
    voice: d && {
      id: d.id, status: d.status, credit: d.credit, limits: d.limits,
      lines: d.lines.map((l) => ({ text: l.text, done: Boolean(l.state) })),
      copy: await copyState(sql, d), paused_by: d.paused_by, why: d.why,
      uses: d.status === "in_use" || d.status === "paused" ? await usesOf(sql, d.id) : [],
    },
  };
}
