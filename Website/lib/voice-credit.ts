// Prepaid voice credit: a member who would rather not get a key of their own
// has shows read on NEON's, at NEON's price (lib/voice-services.ts).
//
// Nobody can owe money. Each piece of speech is paid for before it is asked
// for, in one statement that checks three things at once: the credit that is
// left, the member's own limit for the month, and what they agreed to for this
// episode. A piece that wasn't read is given back.
import { stripeEntitlementLivemode } from "@/lib/entitlements";
import type { VoiceService, VoiceServiceRules } from "@/lib/voice-services";
import { LETTERS_A_MINUTE, serviceName } from "@/lib/voice-services";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const MICROS_PER_CENT = 10_000;
/** The month a limit counts in, Eastern time: "2026-12". */
export const creditMonth = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);

/** Something about the credit stops the recording. Trying again won't help. */
export class VoiceCreditError extends Error {}

export interface CreditState {
  /** What is left. Below zero only after a refund or a disputed payment. */
  balance: number;
  spentThisMonth: number;
  /** Null: the member hasn't set one, so nothing can be spent. */
  limit: number | null;
}

/** All in micros. */
export async function creditState(db: SqlFn, userId: string, now = new Date(), livemode = stripeEntitlementLivemode()): Promise<CreditState> {
  const rows = (await db`
    select coalesce(sum(micros), 0) as balance,
      -coalesce(sum(case when kind in ('spend', 'back') and month = ${creditMonth(now)} then micros end), 0) as spent,
      (select voice_limit_cents from users where id = ${userId}) as cents
    from voice_credit where user_id = ${userId} and livemode = ${livemode}
  `) as { balance: number; spent: number; cents: number | null }[];
  const row = rows[0];
  return { balance: Number(row.balance), spentThisMonth: Number(row.spent), limit: row.cents === null ? null : Number(row.cents) * MICROS_PER_CENT };
}

/** What can be spent right now. */
export const creditToSpend = (s: CreditState): number =>
  s.limit === null ? 0 : Math.max(0, Math.min(s.balance, s.limit - s.spentThisMonth));

/** Fish counts bytes, the others letters. */
const lettersOf = (service: VoiceService, text: string) => (service === "fish" ? Buffer.byteLength(text, "utf8") : text.length);

export const sells = (rules: VoiceServiceRules, creditOpen: boolean): boolean => creditOpen && rules.company && rules.priceMicros > 0;

/** What an episode would cost. `most` leaves room for a script that comes out
 * longer; the member agrees to that, and never pays more. */
export function voiceQuote(minutes: number, priceMicros: number): { about: number; most: number } {
  const about = minutes * LETTERS_A_MINUTE * priceMicros;
  return { about, most: Math.ceil((about * 1.25) / MICROS_PER_CENT) * MICROS_PER_CENT };
}

interface Payer { userId: string; runId: string; capMicros: number }

/** Pays for one piece of speech, unless it was paid for already: a try that
 * died after paying never handed over its audio. Throws when it can't pay, and
 * then nothing was taken. Answers the payment's id. */
async function pay(db: SqlFn, who: Payer, service: VoiceService, piece: string, letters: number, cost: number): Promise<string> {
  const id = crypto.randomUUID();
  piece = `${who.runId}:${service}:${piece}`;
  const month = creditMonth();
  const livemode = stripeEntitlementLivemode();
  const taken = (await db`
    insert into voice_credit (id, user_id, kind, micros, service, characters, run_id, piece, livemode, month)
    select ${id}, ${who.userId}, 'spend', ${-cost}, ${service}, ${letters}, ${who.runId}, ${piece}, ${livemode}, ${month}
    where coalesce((select sum(micros) from voice_credit where piece = ${piece}), 0) = 0
      and (select coalesce(sum(micros), 0) from voice_credit where user_id = ${who.userId} and livemode = ${livemode}) >= ${cost}
      and ${cost} - (select coalesce(sum(micros), 0) from voice_credit
        where user_id = ${who.userId} and livemode = ${livemode} and month = ${month} and kind in ('spend', 'back'))
        <= coalesce((select voice_limit_cents from users where id = ${who.userId}), 0) * ${MICROS_PER_CENT}
      and ${cost} - (select coalesce(sum(micros), 0) from voice_credit where run_id = ${who.runId} and livemode = ${livemode}) <= ${who.capMicros}
    returning id
  `) as { id: string }[];
  if (!taken[0]) {
    const [paid] = (await db`
      select id from voice_credit s where piece = ${piece} and kind = 'spend' and not exists (select 1 from voice_credit b where b.id = 'back:' || s.id)
    `) as { id: string }[];
    if (paid) return paid.id;
    const state = await creditState(db, who.userId);
    throw new VoiceCreditError(
      state.balance < cost ? "The voice credit ran out. What was recorded is kept: add credit to finish the episode."
        : creditToSpend(state) < cost ? "This month's voice credit limit was reached. What was recorded is kept: raise the limit to finish the episode."
          : "This episode came out longer than the price you agreed to. What was recorded is kept: agree to the new price to finish it.",
    );
  }
  return id;
}

/** Reads a piece on NEON's key and takes its price from the member's credit.
 * `piece`: its name within the run, the same when it is tried again. */
export async function paidWithCredit<T>(db: SqlFn, who: Payer, service: VoiceService, rules: VoiceServiceRules, creditOpen: boolean, text: string, piece: string, work: () => Promise<T>): Promise<T> {
  if (!sells(rules, creditOpen)) throw new VoiceCreditError(`${serviceName(service)} isn't sold on NEON right now. Pick another voice for the show.`);
  const letters = lettersOf(service, text);
  const cost = letters * rules.priceMicros;
  const id = await pay(db, who, service, piece, letters, cost);
  try {
    return await work();
  } catch (err) {
    await db`
      insert into voice_credit (id, user_id, kind, micros, service, characters, run_id, piece, livemode, month)
      select ${`back:${id}`}, user_id, 'back', -micros, service, characters, run_id, piece, livemode, month from voice_credit where id = ${id}
      on conflict (id) do nothing
    `;
    throw err;
  }
}

/** Before the first piece: is there enough for the whole script? Otherwise it
 * would stop half way with money spent. */
export async function checkCreditFor(db: SqlFn, who: Payer, micros: number): Promise<void> {
  const [{ n }] = (await db`select count(*) as n from voice_credit where run_id = ${who.runId}`) as { n: number }[];
  if (Number(n) > 0) return; // Under way: each piece checks for itself.
  if (micros > who.capMicros) throw new VoiceCreditError("This episode came out longer than the price you agreed to. Nothing was spent: agree to the new price to record it.");
  if (micros > creditToSpend(await creditState(db, who.userId))) throw new VoiceCreditError("There isn't enough voice credit for this episode. Nothing was spent: add credit or raise your limit to record it.");
}

/** What was already paid for some of a run's pieces, in micros: they are read
 * again without being paid again, for example when their audio was lost. */
export async function paidFor(db: SqlFn, runId: string, pieceIds: string[]): Promise<number> {
  const rows = (await db`select piece, -sum(micros) as paid from voice_credit where run_id = ${runId} group by piece`) as { piece: string | null; paid: number }[];
  return rows.reduce((n, r) => n + (pieceIds.some((id) => r.piece?.includes(`:${id}:`)) ? Number(r.paid) : 0), 0);
}

/** What the member has paid for this run so far, in micros. */
export async function spentOn(db: SqlFn, runId: string): Promise<number> {
  const [row] = (await db`select -coalesce(sum(micros), 0) as n from voice_credit where run_id = ${runId}`) as { n: number }[];
  return Number(row.n);
}

export const lettersCost = (service: VoiceService, text: string, rules: VoiceServiceRules): number => lettersOf(service, text) * rules.priceMicros;

export async function setCreditLimit(db: SqlFn, userId: string, cents: number): Promise<void> {
  await db`update users set voice_limit_cents = ${cents} where id = ${userId}`;
}

export async function creditHistory(db: SqlFn, userId: string, livemode = stripeEntitlementLivemode()) {
  // One line per episode, not per piece.
  return (await db`
    select case when kind in ('spend', 'back') then 'voice' else kind end as what, c.run_id, max(s.title) as show_title,
      sum(micros) as micros, max(c.created_at) as at
    from voice_credit c left join runs r on r.id = c.run_id left join shows s on s.id = r.show_id
    where c.user_id = ${userId} and c.livemode = ${livemode}
    group by case when kind in ('spend', 'back') then coalesce(c.run_id, c.id) else c.id end
    having sum(micros) <> 0
    order by at desc limit 50
  `) as { what: string; run_id: string | null; show_title: string | null; micros: number; at: string }[];
}
