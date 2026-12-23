import type { Caller } from "@/lib/current-user";
import { runsShows } from "@/lib/auth";

/** The signed-in person made this show. For pages, which already hold the row. */
export function canManageOwnShow(session: { user?: object | null } | null | undefined, show: { user_id?: string | null }): boolean {
  const userId = (session?.user as { id?: string } | null | undefined)?.id;
  return Boolean(userId) && show.user_id === userId;
}

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

// May the caller read a show's owner-only workbench data — its briefings,
// pronunciation lexicon, or full setup spec? The show's creator, or an
// approved owner, or staff. Anyone else gets the same 404 as a missing show, so the
// check never confirms the show exists. (The show page already gates these
// rows the same way; the API reads behind the owner panels did not.)
export async function callerCanManageShow(db: SqlFn, showId: string, caller: Caller): Promise<boolean> {
  if (runsShows(caller)) return true;
  const rows = (await db`
    select 1 as ok from shows where id = ${showId} and user_id = ${caller.userId}
  `) as { ok: number }[];
  return rows.length > 0;
}
