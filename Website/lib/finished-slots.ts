// A show's next_run_at can end up on a slot whose run already finished: the
// show was edited or switched back on just before air (restartSlot picks the
// slot that is still ahead), or someone moved the slot by hand. The unique
// slot index then refuses a new run for it, the finished run is never claimed
// again, and nothing advances next_run_at, so the show never makes another
// episode (Booked and Cooked sat on Dec 23's slot this way). The hourly
// dispatch calls this first and moves such shows on to their next open slot.
import { advanceShowSlot } from "@/lib/cadence";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

// A show is moved at most this many slots in one pass; more than that and the
// rest waits for the next hourly pass.
const MAX_STEPS = 5;

/** Move every show off a slot whose run already finished. Returns how many
 * slots were skipped past. */
export async function skipFinishedSlots(db: SqlFn): Promise<number> {
  let moved = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    const stuck = (await db`
      select s.id, s.next_run_at from shows s
      where s.is_active = true and s.next_run_at is not null
        and exists (
          select 1 from runs r
          where r.show_id = s.id and r.scheduled_for = s.next_run_at
            -- Done or skipped: the slot is spoken for. Queued, running and
            -- failed runs are still being worked on (failed ones retry, and
            -- the dispatch moves the slot itself once their tries run out).
            and r.status in ('done', 'skipped')
        )
    `) as { id: string; next_run_at: string }[];
    if (!stuck.length) break;
    for (const show of stuck) {
      console.warn(`[dispatch] show ${show.id} was still on ${show.next_run_at}, which already has its episode; moving on`);
      await advanceShowSlot(db, show.id, show.next_run_at);
      moved++;
    }
  }
  return moved;
}
