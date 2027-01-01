// The membership rules: which plan someone is on, what they have used, and
// whether they can make another episode. The numbers are settings
// (lib/membership-plans.ts). Everything here is off until `live` is on.
import { effectiveRole } from "@/lib/auth";
import { zonedToUtc } from "@/lib/cadence";
import {
  LEGACY_TIER, changeMembershipConfig, isTier, parseMembershipConfig, premiumAllowance, priceLabel, TIERS,
  type EpisodeKind, type MembershipConfig, type PremiumUnit, type Tier,
} from "@/lib/membership-plans";
import { sql, type Query, type Sql } from "@/lib/db";
import { setSettings } from "@/lib/settings";
import { FREE_RESOURCES, type Resources } from "@/lib/resources";
import { creditState, creditToSpend, lettersCost, MICROS_PER_CENT, sells, voiceQuote, type CreditState } from "@/lib/voice-credit";
import { isVoiceService, serviceName, VOICE_SERVICES, type VoiceService } from "@/lib/voice-services";
import { voiceSource } from "@/lib/voices";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
type TxFn = (strings: TemplateStringsArray, ...values: unknown[]) => Query;

export const MEMBERSHIP_SETTING = "membership_config";
/** Cancelled episodes that give the allowance back, a day. The rest count, so
 * nobody can use up the free AI by starting and stopping. */
export const CANCELS_GIVEN_BACK = 2;

/** Throws when it can't be read. getSettings() would answer "nothing saved",
 * which here would mean: no memberships, so no limits. */
async function savedConfig(): Promise<string | undefined> {
  const rows = (await sql`select value from app_settings where key = ${MEMBERSHIP_SETTING}`) as { value: string | null }[];
  return rows[0]?.value || undefined;
}

export async function getMembershipConfig(): Promise<MembershipConfig> {
  return parseMembershipConfig(await savedConfig());
}

/** The settings, only when memberships are switched on. */
export async function liveMemberships(): Promise<MembershipConfig | null> {
  const config = await getMembershipConfig();
  return config.live ? config : null;
}

export async function saveMembershipConfig(patch: unknown): Promise<{ config: MembershipConfig } | { error: string }> {
  const changed = changeMembershipConfig(await savedConfig(), patch);
  if ("error" in changed) return changed;
  await setSettings({ [MEMBERSHIP_SETTING]: changed.value });
  return { config: changed.config };
}

export function publicPlan(config: MembershipConfig, tier: Tier) {
  const p = config.plans[tier];
  return {
    id: tier,
    name: p.name,
    price_cents: p.cents,
    price_label: priceLabel(p.cents),
    on_sale: p.cents > 0 && config.live && config.onSale && p.sold,
    shows: p.shows,
    standard_per_day: p.standardPerDay,
    max_minutes: p.maxMinutes,
    premium_per_month: premiumAllowance(p, config.premiumUnit),
    voice_minutes: p.voiceMinutes,
  };
}

/** GET /api/memberships: what anyone may see. */
export function publicPlans(config: MembershipConfig) {
  return {
    live: config.live,
    on_sale: config.onSale,
    premium_open: config.premiumOpen,
    premium_unit: config.premiumUnit,
    voices_open: config.voicesOpen,
    credit_open: config.creditOpen,
    plans: TIERS.map((tier) => publicPlan(config, tier)),
  };
}

// ---------- Which plan ----------

export interface Membership {
  tier: Tier;
  /** The day the plan's month starts on. */
  since: string | null;
}

/** The bigger of what was given by hand and what is paid for. Light and Glow
 * from before count as LEGACY_TIER. */
export async function membershipOf(db: SqlFn, userId: string, livemode?: boolean): Promise<Membership> {
  const { stripeEntitlementLivemode } = await import("@/lib/entitlements");
  const mode = livemode ?? stripeEntitlementLivemode();
  const [users, paid] = (await Promise.all([
    db`select membership, membership_since, is_subscriber, is_lights, created_at from users where id = ${userId} limit 1`,
    db`
      select tier, coalesce(anchor_at, created_at) as since from stripe_subscriptions
      where user_id = ${userId} and tier is not null and livemode = ${mode}
        and status in ('active', 'trialing', 'past_due')
        and period_end > strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 days')
    `,
  ])) as [
    { membership: string | null; membership_since: string | null; is_subscriber: unknown; is_lights: unknown; created_at: string }[],
    { tier: string; since: string }[],
  ];
  const user = users[0];
  const found: Membership[] = paid.flatMap((row) => (isTier(row.tier) ? [{ tier: row.tier, since: row.since }] : []));
  if (user && isTier(user.membership)) found.push({ tier: user.membership, since: user.membership_since ?? user.created_at });
  else if (user && !paid.length && (user.is_subscriber || user.is_lights)) {
    found.push({ tier: LEGACY_TIER[user.is_subscriber ? "glow" : "light"], since: user.created_at });
  }
  found.sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier));
  return found[0] ?? { tier: "listener", since: null };
}

// ---------- Days and months ----------

/** Today's date where the free episode resets, and when tomorrow starts there. */
export function resetDay(now: Date, timeZone: string): { day: string; endsAt: string } {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [y, m, d] = day.split("-").map(Number);
  return { day, endsAt: zonedToUtc(y, m, d + 1, 0, 0, timeZone).toISOString() };
}

/** The month a plan is in, counted from the day it started. One that started on
 * the 31st turns over on the last day of a shorter month. */
export function premiumMonth(since: string, now: Date): { from: string; to: string } {
  const start = new Date(since);
  const at = (n: number): Date => {
    const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1));
    const last = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
    month.setUTCDate(Math.min(start.getUTCDate(), last));
    month.setUTCHours(start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), start.getUTCMilliseconds());
    return month;
  };
  let n = (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + now.getUTCMonth() - start.getUTCMonth();
  if (at(n) > now) n--;
  return { from: at(n).toISOString(), to: at(n + 1).toISOString() };
}

// ---------- What was used ----------

/** `standard` is the whole account today; `standardByShow` the same, show by show. */
export interface MemberUsage { standard: number; standardByShow: Record<string, number>; premium: number; voice: number; shows: number }

/** What counts against the plan. The view generation_use (db/d1/0026) says what
 * each episode still counts for. */
export async function memberUsage(db: SqlFn, userId: string, day: string, monthFrom: string, unit: PremiumUnit): Promise<MemberUsage> {
  // Each show has its own free episode. What a deleted show used stays counted
  // for the account, under no show.
  const byShow = db`
    select r.show_id, count(case when u.state = 'used' then 1 end) + max(0, count(case when u.state = 'cancelled' then 1 end) - ${CANCELS_GIVEN_BACK}) as n
    from generation_use u left join runs r on r.id = u.run_id
    where u.user_id = ${userId} and u.kind = 'standard' and u.day = ${day}
    group by r.show_id
  ` as unknown as Promise<{ show_id: string | null; n: number }[]>;
  const totals = db`
    select
      (select coalesce(sum(case when ${unit} = 'minutes' then minutes else 1 end), 0)
        from generation_use where user_id = ${userId} and kind = 'premium' and created_at >= ${monthFrom} and state = 'used') as premium,
      (select coalesce(sum(voice_minutes), 0)
        from generation_use where user_id = ${userId} and created_at >= ${monthFrom} and state = 'used') as voice,
      (select count(*) from shows where user_id = ${userId}) as shows
  ` as unknown as Promise<Omit<MemberUsage, "standard" | "standardByShow">[]>;
  const [standard, rows] = await Promise.all([byShow, totals]);
  return {
    standard: standard.reduce((sum, row) => sum + Number(row.n), 0),
    standardByShow: Object.fromEntries(standard.flatMap((row) => (row.show_id ? [[row.show_id, Number(row.n)]] : []))),
    premium: Number(rows[0]?.premium ?? 0), voice: Number(rows[0]?.voice ?? 0), shows: Number(rows[0]?.shows ?? 0),
  };
}

/** The most free episodes an account can make in a day: one round of every show
 * its plan allows. Deleting a show and making another doesn't get past it. */
export const standardCeiling = (rules: MemberState["rules"]): number => rules.standardPerDay * rules.shows;

export interface MemberState extends Membership {
  config: MembershipConfig;
  rules: MembershipConfig["plans"][Tier];
  usage: MemberUsage;
  day: string;
  dayEndsAt: string;
  month: { from: string; to: string };
}

export async function memberState(db: SqlFn, userId: string, config: MembershipConfig, now = new Date()): Promise<MemberState> {
  const membership = await membershipOf(db, userId);
  const { day, endsAt } = resetDay(now, config.timeZone);
  const month = premiumMonth(membership.since ?? now.toISOString(), now);
  const usage = await memberUsage(db, userId, day, month.from, config.premiumUnit);
  return { ...membership, config, rules: config.plans[membership.tier], usage, day, dayEndsAt: endsAt, month };
}

// ---------- May they? ----------

export type RefusalCode = "standard_used" | "premium_used" | "premium_plan" | "premium_closed" | "premium_voice" | "voice_used" | "voice_credit" | "credit_low" | "shows" | "length";
export interface Refusal { code: RefusalCode; error: string; status: number; resets_at?: string; quote?: VoiceQuote }
/** What reading an episode on NEON's keys would cost, in cents. */
export interface VoiceQuote { about_cents: number; most_cents: number; to_spend_cents: number; limit_set: boolean }

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function refuseEpisode(state: MemberState, kind: EpisodeKind, minutes: number, showId: string): Refusal | null {
  const { config, rules, usage } = state;
  if (kind === "standard") {
    const all = standardCeiling(rules);
    const showIsOut = (usage.standardByShow[showId] ?? 0) >= rules.standardPerDay;
    if (!showIsOut && usage.standard < all) return null;
    return {
      code: "standard_used", status: 429, resets_at: state.dayEndsAt,
      error: !showIsOut ? `You've made all ${count(all, "free episode")} your plan allows in a day. You get more tomorrow.`
        : rules.standardPerDay === 1 ? "You've made today's free episode for this show. It gets another one tomorrow."
        : `You've made all ${count(rules.standardPerDay, "free episode")} for this show today. It gets more tomorrow.`,
    };
  }
  if (!config.premiumOpen) return { code: "premium_closed", status: 403, error: "Premium episodes aren't open yet. You can make a standard one." };
  const allowed = premiumAllowance(rules, config.premiumUnit);
  if (allowed === 0) return { code: "premium_plan", status: 403, error: `${rules.name} doesn't include premium episodes. Pick a bigger plan to make them.` };
  const cost = config.premiumUnit === "minutes" ? minutes : 1;
  if (usage.premium + cost <= allowed) return null;
  const left = Math.max(0, allowed - usage.premium);
  return {
    code: "premium_used", status: 429, resets_at: state.month.to,
    error: config.premiumUnit === "minutes" && left > 0
      ? `This episode needs ${minutes} premium minutes and you have ${left} left this month.`
      : `You've used this month's ${allowed} premium ${config.premiumUnit}.`,
  };
}

/** `ahead`: shows being made in the same request, before this one. */
export function refuseShow(state: MemberState, ahead = 0): Refusal | null {
  if (state.usage.shows + ahead < state.rules.shows) return null;
  return { code: "shows", status: 403, error: `${state.rules.name} comes with ${count(state.rules.shows, "show")}, and you have ${state.usage.shows + ahead}. Delete one to make another, or pick a bigger plan.` };
}

/** `was`: the length the show already has. One that was longer than a smaller
 * plan allows can still be edited, and is made at the plan's length. */
export function refuseLength(state: MemberState, minutes: number, was = 0): Refusal | null {
  if (minutes <= state.rules.maxMinutes || minutes <= was) return null;
  return { code: "length", status: 400, error: `${state.rules.name} episodes can be up to ${state.rules.maxMinutes} minutes. Pick a shorter length or a bigger plan.` };
}

/** Why cloned voices can't come out of the plan's minutes. */
export function refuseClone(state: MemberState, kind: EpisodeKind, minutes: number): Refusal | null {
  const { config, rules, usage } = state;
  const no = (error: string): Refusal => ({ code: "premium_voice", status: 409, error });
  if (!config.voicesOpen || !config.premiumOpen) return no("This show uses a cloned voice, and those aren't open yet. Pick a free voice for the show.");
  if (rules.voiceMinutes === 0) return no(`${rules.name} doesn't come with cloned voices. Pick a free voice for the show, or a bigger plan.`);
  if (kind !== "premium") return no("Cloned voices are part of premium episodes. Make this one premium, or pick a free voice for the show.");
  if (usage.voice + minutes <= rules.voiceMinutes) return null;
  return {
    code: "voice_used", status: 429, resets_at: state.month.to,
    error: `This episode needs ${minutes} cloned-voice minutes and you have ${Math.max(0, rules.voiceMinutes - usage.voice)} left this month.`,
  };
}

interface VoicedShow { voice_id?: string | null; hosts?: { voice?: string }[] | null }
const PAID_SOURCES = ["openai", "assemblyai", "elevenlabs", "fish"] as const;

/** The services members may use a key of their own for. */
export const ownKeyServices = (config: MembershipConfig): string[] => VOICE_SERVICES.filter((id) => config.voiceServices[id].own);

export interface VoiceNeed {
  clone: boolean;
  /** Paid services the member has no key of their own for. */
  paid: string[];
}

/** What reading this show takes, beyond free voices and the member's own keys. */
export async function voiceNeed(show: VoicedShow, userId: string, config: MembershipConfig): Promise<VoiceNeed> {
  const voices = [show.voice_id, ...(Array.isArray(show.hosts) ? show.hosts.map((h) => h?.voice) : [])].filter((v): v is string => Boolean(v?.trim()));
  const used = PAID_SOURCES.filter((source) => voices.some((v) => voiceSource(v) === source));
  const need: VoiceNeed = { clone: voices.some((v) => /^\s*clone:/i.test(v)), paid: [] };
  if (!used.length) return need;
  const { voiceKeyStatus } = await import("@/lib/personal-voice-keys");
  const { saved } = await voiceKeyStatus(userId);
  need.paid = used.filter((source) => !(saved[source] && ownKeyServices(config).includes(source)));
  return need;
}

/** The price the person said yes to, from a request: `most_cents` of the quote
 * they saw. If it has gone up since, they are asked again. */
export const agreedCents = (body: unknown): number | null => {
  const cents = (body as { voice_credit_cents?: unknown } | null)?.voice_credit_cents;
  return typeof cents === "number" && Number.isInteger(cents) && cents >= 0 ? cents : null;
};

export function quoteFor(price: { about: number; most: number }, credit: CreditState): VoiceQuote {
  const cents = (micros: number) => Math.ceil(micros / MICROS_PER_CENT);
  return { about_cents: cents(price.about), most_cents: cents(price.most), to_spend_cents: Math.floor(creditToSpend(credit) / MICROS_PER_CENT), limit_set: credit.limit !== null };
}

/** What reading these pieces takes from the member's credit, in micros. */
export async function creditFor(pieces: { line: { text: string; voice: string | null } }[], userId: string, clonesInPlan: boolean, config: MembershipConfig): Promise<number> {
  const { paid } = await voiceNeed({ hosts: pieces.map((p) => ({ voice: p.line.voice ?? undefined })) }, userId, config);
  let micros = 0;
  for (const { line } of pieces) {
    const service = /^\s*clone:/i.test(line.voice ?? "") ? (clonesInPlan ? null : "clone") : voiceSource(line.voice);
    if (isVoiceService(service) && (service === "clone" || paid.includes(service))) micros += lettersCost(service, line.text, config.voiceServices[service]);
  }
  return micros;
}

/** How an episode's voices are paid for, or why they can't be. */
export type VoicePlan = { voiceMinutes: number; creditMicros: number } | { refusal: Refusal };

export async function planVoices(db: SqlFn, state: MemberState, ask: { userId: string; kind: EpisodeKind; minutes: number; need: VoiceNeed; agreedCents: number | null }): Promise<VoicePlan> {
  const { config } = state;
  const { need, minutes } = ask;
  const sold = (id: VoiceService) => sells(config.voiceServices[id], config.creditOpen);
  const onCredit: VoiceService[] = [];
  let voiceMinutes = 0;
  if (need.clone) {
    const refusal = refuseClone(state, ask.kind, minutes);
    if (!refusal) voiceMinutes = minutes;
    else if (sold("clone")) onCredit.push("clone");
    else return { refusal };
  }
  for (const source of need.paid) {
    if (isVoiceService(source) && sold(source)) onCredit.push(source);
    else {
      const own = isVoiceService(source) && config.voiceServices[source].own;
      const name = isVoiceService(source) ? serviceName(source) : "a service NEON doesn't offer any more";
      return { refusal: { code: "premium_voice", status: 409, error: `This show uses a voice from ${name}. ${own ? "Add your own key for it, or pick a free voice for the show." : "Pick another voice for the show."}` } };
    }
  }
  if (!onCredit.length) return { voiceMinutes, creditMicros: 0 };

  // Nobody knows yet which host says how much: the dearest voice is the price to agree to.
  const quote = voiceQuote(minutes, Math.max(...onCredit.map((id) => config.voiceServices[id].priceMicros)));
  const credit = await creditState(db, ask.userId);
  const shown = quoteFor(quote, credit);
  if (ask.agreedCents === null || shown.most_cents > ask.agreedCents) {
    return { refusal: { code: "voice_credit", status: 402, quote: shown, error: "This show's voice is paid from your voice credit. Check the price first." } };
  }
  if (quote.most > creditToSpend(credit)) {
    const error = credit.limit === null ? "Set a monthly limit for your voice credit first." : credit.balance < quote.most ? "There isn't enough voice credit for this episode. Add some, or use your own key." : "This episode would go over your monthly voice limit.";
    return { refusal: { code: "credit_low", status: 402, quote: shown, error } };
  }
  return { voiceMinutes, creditMicros: quote.most };
}

// ---------- Asking for an episode ----------

/**
 * Takes the allowance and makes the run, in one step that can't be split: two
 * taps at the same moment can't both have the last free episode. The refusals
 * above explain a no; the counting here decides it. Null when the allowance
 * went, or the show already has an episode under way.
 */
export async function takeEpisode(
  db: SqlFn,
  state: MemberState,
  ask: { userId: string; showId: string; kind: EpisodeKind; minutes: number; voiceMinutes?: number; creditMicros?: number; now?: Date },
): Promise<string | null> {
  const runId = crypto.randomUUID();
  const now = (ask.now ?? new Date()).toISOString();
  const free = ask.kind === "standard";
  const { rules, config, day, month } = state;
  const voice = ask.voiceMinutes ?? 0;
  const credit = ask.creditMicros ?? 0;
  const charge = free
    ? (tx: TxFn) => tx`
        insert into generation_charges (run_id, user_id, kind, day, minutes, voice_credit, created_at)
        select ${runId}, ${ask.userId}, 'standard', ${day}, ${ask.minutes}, ${credit}, ${now}
        where not exists (select 1 from runs where show_id = ${ask.showId} and status in ('queued', 'running') and scheduled_for is null)
          and (
            select count(case when u.state = 'used' then 1 end) + max(0, count(case when u.state = 'cancelled' then 1 end) - ${CANCELS_GIVEN_BACK})
            from generation_use u join runs r on r.id = u.run_id
            where u.user_id = ${ask.userId} and u.kind = 'standard' and u.day = ${day} and r.show_id = ${ask.showId}
          ) < ${rules.standardPerDay}
          and (
            select coalesce(sum(n), 0) from (
              select count(case when u.state = 'used' then 1 end) + max(0, count(case when u.state = 'cancelled' then 1 end) - ${CANCELS_GIVEN_BACK}) as n
              from generation_use u left join runs r on r.id = u.run_id
              where u.user_id = ${ask.userId} and u.kind = 'standard' and u.day = ${day}
              group by r.show_id
            )
          ) < ${standardCeiling(rules)}
        returning run_id
      `
    : (tx: TxFn) => tx`
        insert into generation_charges (run_id, user_id, kind, day, minutes, voice_minutes, voice_credit, created_at)
        select ${runId}, ${ask.userId}, 'premium', ${day}, ${ask.minutes}, ${voice}, ${credit}, ${now}
        where not exists (select 1 from runs where show_id = ${ask.showId} and status in ('queued', 'running') and scheduled_for is null)
          and (
            select coalesce(sum(case when ${config.premiumUnit} = 'minutes' then minutes else 1 end), 0)
            from generation_use where user_id = ${ask.userId} and kind = 'premium' and created_at >= ${month.from} and state = 'used'
          ) + ${config.premiumUnit === "minutes" ? ask.minutes : 1} <= ${premiumAllowance(rules, config.premiumUnit)}
          and (${voice} = 0 or (
            select coalesce(sum(voice_minutes), 0)
            from generation_use where user_id = ${ask.userId} and created_at >= ${month.from} and state = 'used'
          ) + ${voice} <= ${rules.voiceMinutes})
        returning run_id
      `;
  const done = (await (db as Sql).transaction((tx) => [
    charge(tx),
    tx`
      insert into runs (id, show_id, status, resources, queued_at, started_at)
      select ${runId}, ${ask.showId}, ${free ? "queued" : "running"}, ${free ? "free" : "premium"}, ${free ? now : null}, ${now}
      where exists (select 1 from generation_charges where run_id = ${runId})
      returning id
    `,
  ])) as { id?: string }[][];
  return done[1]?.[0]?.id ?? null;
}

/** The same for a run the schedule made. True when it may go ahead; asking
 * again for a run that has its place already is fine. */
export async function takeScheduled(db: SqlFn, state: MemberState, ask: { userId: string; showId: string; runId: string; minutes: number; now?: Date }): Promise<boolean> {
  const mine = (await db`select 1 as ok from generation_charges where run_id = ${ask.runId}`) as unknown[];
  if (mine.length) return true;
  const now = (ask.now ?? new Date()).toISOString();
  const rows = (await db`
    insert into generation_charges (run_id, user_id, kind, day, minutes, created_at)
    select ${ask.runId}, ${ask.userId}, 'standard', ${state.day}, ${ask.minutes}, ${now}
    where (
      select count(case when u.state = 'used' then 1 end) + max(0, count(case when u.state = 'cancelled' then 1 end) - ${CANCELS_GIVEN_BACK})
      from generation_use u join runs r on r.id = u.run_id
      where u.user_id = ${ask.userId} and u.kind = 'standard' and u.day = ${state.day} and r.show_id = ${ask.showId}
    ) < ${state.rules.standardPerDay}
    and (
      select coalesce(sum(n), 0) from (
        select count(case when u.state = 'used' then 1 end) + max(0, count(case when u.state = 'cancelled' then 1 end) - ${CANCELS_GIVEN_BACK}) as n
        from generation_use u left join runs r on r.id = u.run_id
        where u.user_id = ${ask.userId} and u.kind = 'standard' and u.day = ${state.day}
        group by r.show_id
      )
    ) < ${standardCeiling(state.rules)}
    on conflict (run_id) do nothing
    returning run_id
  `) as unknown[];
  return rows.length > 0;
}

/** What a run may spend: undefined for NEON's own shows and while memberships
 * are off. Anything that can't be read counts as free, never as paid. */
export async function resourcesForRun(db: SqlFn, showId: string, runId: string | null | undefined): Promise<Resources | undefined> {
  const config = await liveMemberships();
  if (!config) return undefined;
  try {
    const rows = (await db`
      select s.user_id, u.role, u.email, u.owner_approved,
        g.kind, g.voice_minutes, g.voice_credit,
        exists (select 1 from runs r where r.id = ${runId ?? null} and r.resources is not null) as members
      from shows s left join users u on u.id = s.user_id
        left join generation_charges g on g.run_id = ${runId ?? null} and g.user_id = s.user_id
      where s.id = ${showId}
    `) as { user_id: string | null; role: string | null; email: string | null; owner_approved: unknown; kind: EpisodeKind | null; voice_minutes: number | null; voice_credit: number | null; members: unknown }[];
    const row = rows[0];
    // Asked for by a member who has deleted their account since.
    if (row && !row.user_id && Boolean(Number(row.members))) return { ...FREE_RESOURCES, freeModels: config.freeModels };
    // A show with no owner on record is one of NEON's from before accounts. An
    // owner's episode is NEON's too, unless it was counted like a member's:
    // that is how a plan is tried out before anyone can buy it.
    if (!row || !row.user_id || (effectiveRole(row.role, row.email) === "owner" && Boolean(row.owner_approved) && !row.kind)) return undefined;
    const { tier } = await membershipOf(db, row.user_id);
    const premium = row.kind === "premium" && config.premiumOpen;
    return {
      kind: premium ? "premium" : "free",
      clonedVoices: premium && config.voicesOpen && Number(row.voice_minutes ?? 0) > 0,
      ownKeys: ownKeyServices(config),
      credit: config.creditOpen && runId && Number(row.voice_credit ?? 0) > 0 ? { userId: row.user_id, runId, capMicros: Number(row.voice_credit) } : null,
      maxMinutes: config.plans[tier].maxMinutes,
      freeModels: config.freeModels,
    };
  } catch (err) {
    console.error(`[membership] couldn't read what run ${runId} may use, so it stays free: ${err instanceof Error ? err.message : String(err)}`);
    return { ...FREE_RESOURCES, freeModels: config.freeModels, ownKeys: ownKeyServices(config) };
  }
}

/** The answer to a show that is longer than the member's plan allows, or null.
 * `showId`: the show being edited, which may keep the length it has. */
export async function showLengthRefusal(db: SqlFn, subject: { userId: string; isOwner: boolean }, minutes: number, showId?: string): Promise<Refusal | null> {
  if (subject.isOwner) return null;
  const config = await liveMemberships();
  if (!config) return null;
  const [show] = showId ? ((await db`select target_minutes from shows where id = ${showId}`) as { target_minutes: number }[]) : [];
  return refuseLength(await memberState(db, subject.userId, config), minutes, show?.target_minutes ?? 0);
}

/** The longest episode this member's plan makes, or undefined when nothing
 * limits it, so a new show is never set up longer than it can be made. */
export async function longestEpisode(db: SqlFn, subject: { userId: string; isOwner: boolean }): Promise<number | undefined> {
  const config = subject.isOwner ? null : await liveMemberships();
  return config ? config.plans[(await membershipOf(db, subject.userId)).tier].maxMinutes : undefined;
}
