// The four memberships and every number that goes with them. The values here
// are the starting point; Jimmy's changes are saved in Settings
// (app_settings.membership_config) and win over them, so a price or a limit
// changes without a rebuild. Safe in the browser. The rules that use them are
// in lib/membership.ts, and what pages may ask for in docs/MEMBERSHIP-CONTRACT.md.

import { DEFAULT_VOICE_SERVICES, isVoiceService, type VoiceService, type VoiceServiceRules } from "@/lib/voice-services";

export const TIERS = ["listener", "creator", "producer", "network"] as const;
export type Tier = (typeof TIERS)[number];
export type PaidTier = Exclude<Tier, "listener">;
export const PAID_TIERS = TIERS.filter((t): t is PaidTier => t !== "listener");

export const isTier = (value: unknown): value is Tier => (TIERS as readonly unknown[]).includes(value);
export const isPaidTier = (value: unknown): value is PaidTier => isTier(value) && value !== "listener";

/** What one unit of a premium allowance is. */
export type PremiumUnit = "episodes" | "minutes";
/** standard: made on free resources only. premium: written and researched by
 * NEON's paid writer, and in the show's cloned voices while the plan has voice
 * minutes left. Never the fact-check crew's paid models or other paid voices. */
export type EpisodeKind = "standard" | "premium";

export interface TierRules {
  name: string;
  /** A month, in cents. 0 is free. */
  cents: number;
  /** Can be bought once paid memberships are on sale. Off: "Coming soon". */
  sold: boolean;
  shows: number;
  /** Free episodes a day for each show. */
  standardPerDay: number;
  maxMinutes: number;
  /** A month, for each way of counting; premiumUnit says which one applies. */
  premiumEpisodes: number;
  premiumMinutes: number;
  /** Minutes a month a premium episode may read in the show's own cloned
   * voices. 0: the plan has none. */
  voiceMinutes: number;
}

export interface MembershipConfig {
  /** Off: the website keeps the old plans and limits (lib/plans.ts, lib/limits.ts). */
  live: boolean;
  /** Paid memberships can be bought. */
  onSale: boolean;
  /** Premium episodes can be made. */
  premiumOpen: boolean;
  /** Cloned voices can be used, up to the plan's voiceMinutes. */
  voicesOpen: boolean;
  /** Members can buy voice credit and have shows read on NEON's keys. */
  creditOpen: boolean;
  /** What a top-up can be, in cents. */
  creditPacks: number[];
  /** The most credit anyone can hold, in cents. */
  creditMax: number;
  voiceServices: Record<VoiceService, VoiceServiceRules>;
  premiumUnit: PremiumUnit;
  /** The free episode comes back at midnight here. */
  timeZone: string;
  /** Free AI models members' standard episodes may use. */
  freeModels: string[];
  /** Free AI requests a day (UTC), shared by the whole site. */
  freeRequestsPerDay: number;
  /** Of those, kept back for NEON's own shows. */
  freeRequestsReserved: number;
  /** Standard episodes being written at the same time. */
  freeAtOnce: number;
  /** Kokoro's voices can be picked. */
  kokoroOpen: boolean;
  /** Letters Kokoro may read a day (UTC), for the whole site. */
  kokoroLettersPerDay: number;
  /** Shows NEON's own machines may read (lib/machine-jobs.ts): their ids, or "all". */
  machineShows: string[];
  plans: Record<Tier, TierRules>;
}

export const DEFAULT_MEMBERSHIPS: MembershipConfig = {
  live: false,
  onSale: false,
  premiumOpen: false,
  voicesOpen: false,
  creditOpen: false,
  creditPacks: [500, 1000, 2500, 5000],
  creditMax: 20_000,
  voiceServices: DEFAULT_VOICE_SERVICES,
  premiumUnit: "episodes",
  timeZone: "America/New_York",
  freeModels: ["z-ai/glm-5.3:free", "prime-intellect/intellect-4:free", "particle-ai/particle-1:free", "google/gemma-4-31b-it:free", "perplexity/pplx-decider-v1.3:free"],
  freeRequestsPerDay: 1000,
  freeRequestsReserved: 100,
  freeAtOnce: 2,
  kokoroOpen: false,
  kokoroLettersPerDay: 1_000_000,
  machineShows: [],
  plans: {
    listener: { name: "Listener", cents: 0, sold: true, shows: 3, standardPerDay: 1, maxMinutes: 15, premiumEpisodes: 0, premiumMinutes: 0, voiceMinutes: 0 },
    creator: { name: "Creator", cents: 499, sold: true, shows: 5, standardPerDay: 1, maxMinutes: 30, premiumEpisodes: 10, premiumMinutes: 150, voiceMinutes: 0 },
    producer: { name: "Producer", cents: 999, sold: true, shows: 15, standardPerDay: 1, maxMinutes: 45, premiumEpisodes: 25, premiumMinutes: 375, voiceMinutes: 0 },
    // Waits for its cloned-voice minutes (jimmy, Dec 31: sell the other two).
    network: { name: "Network", cents: 1999, sold: false, shows: 50, standardPerDay: 1, maxMinutes: 45, premiumEpisodes: 30, premiumMinutes: 1350, voiceMinutes: 600 },
  },
};

/** Stripe product ids are fixed; a price is found by its lookup key. `livePriceId` is the same price by
 * its own id, for a key that may sell but not look prices up (lib/stripe-billing.ts startCheckout). */
export const STRIPE_TIERS: Record<PaidTier, { productId: string; lookupKey: string; livePriceId: string }> = {
  creator: { productId: "neon_creator", lookupKey: "neon_creator_monthly", livePriceId: "price_1UsV4SDXxlZFfLZle31ThZkf" },
  producer: { productId: "neon_producer", lookupKey: "neon_producer_monthly", livePriceId: "price_1UsV4TDXxlZFfLZlEo1QrMW6" },
  network: { productId: "neon_network", lookupKey: "neon_network_monthly", livePriceId: "price_1UsV4UDXxlZFfLZlkBSp5WCG" },
};

/** Where an old Light or Glow account stands until it is moved for good. */
export const LEGACY_TIER: Record<"light" | "glow", PaidTier> = { light: "creator", glow: "creator" };

export const premiumAllowance = (rules: TierRules, unit: PremiumUnit): number =>
  unit === "minutes" ? rules.premiumMinutes : rules.premiumEpisodes;

export const priceLabel = (cents: number): string => (cents === 0 ? "Free" : `$${(cents / 100).toFixed(2)}`);

// ---------- Reading and changing the settings ----------

type Check = (value: unknown) => string | null;
const flag: Check = (v) => (typeof v === "boolean" ? null : "needs to be true or false");
const whole = (min: number, max: number): Check => (v) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? null : `needs to be a whole number from ${min} to ${max}`;
const zone: Check = (v) => {
  try {
    if (typeof v !== "string" || !v) return "needs to be a time zone";
    new Intl.DateTimeFormat("en-US", { timeZone: v });
    return null;
  } catch {
    return "isn't a time zone";
  }
};

const FIELDS: Record<Exclude<keyof MembershipConfig, "plans" | "voiceServices">, Check> = {
  live: flag,
  onSale: flag,
  kokoroOpen: flag,
  kokoroLettersPerDay: whole(0, 20_000_000),
  machineShows: (v) => (Array.isArray(v) && v.length <= 200 && v.every((id) => typeof id === "string" && /^[\w-]{1,60}$/.test(id)) ? null : 'needs to list show ids, or "all"'),
  premiumOpen: flag,
  voicesOpen: flag,
  creditOpen: flag,
  creditPacks: (v) => (Array.isArray(v) && v.length > 0 && v.length <= 8 && v.every((c) => Number.isInteger(c) && c >= 500 && c <= 20_000) ? null : "needs to list amounts from 500 to 20000 cents"),
  creditMax: whole(500, 100_000),
  premiumUnit: (v) => (v === "episodes" || v === "minutes" ? null : 'needs to be "episodes" or "minutes"'),
  timeZone: zone,
  // Only a model whose name says it is free can ever be on this list.
  freeModels: (v) => (Array.isArray(v) && v.length > 0 && v.length <= 20 && v.every((m) => typeof m === "string" && /^[\w./-]+:free$/.test(m)) ? null : "needs to list free models, each ending in :free"),
  freeRequestsPerDay: whole(0, 1_000_000),
  freeRequestsReserved: whole(0, 1_000_000),
  freeAtOnce: whole(0, 20),
};
const PLAN_FIELDS: Record<keyof TierRules, Check> = {
  name: (v) => (typeof v === "string" && v.trim().length > 0 && v.length <= 40 ? null : "needs to be a name of up to 40 letters"),
  cents: whole(0, 100_000),
  sold: flag,
  shows: whole(0, 1000),
  standardPerDay: whole(0, 24),
  maxMinutes: whole(1, 120),
  premiumEpisodes: whole(0, 10_000),
  premiumMinutes: whole(0, 100_000),
  voiceMinutes: whole(0, 100_000),
};

const SERVICE_FIELDS: Record<keyof VoiceServiceRules, Check> = {
  own: flag,
  company: flag,
  listMicros: whole(0, 1000),
  priceMicros: whole(0, 1000),
  referralUrl: (v) => (v === "" || (typeof v === "string" && v.length <= 300 && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[\w./?=&%-]*$/i.test(v)) ? null : "needs to be an https address"),
};
/** Settings with one set of fields for each of something. */
const GROUPS: Record<string, { is: (id: unknown) => boolean; what: string; fields: Record<string, Check> }> = {
  plans: { is: isTier, what: "a plan", fields: PLAN_FIELDS },
  voiceServices: { is: isVoiceService, what: "a voice service", fields: SERVICE_FIELDS },
};

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const own = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

/** Splits a patch into what is right and what is wrong, field by field. */
function sift(patch: unknown): { good: Loose; bad: string[] } {
  if (!isObject(patch)) return { good: {}, bad: ["Send the settings to change."] };
  const good: Loose = {};
  const bad: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (own(GROUPS, key)) {
      const { is, what, fields } = GROUPS[key];
      if (!isObject(value)) { bad.push(`${key} needs to name what to change`); continue; }
      const group: Loose = {};
      for (const [id, rules] of Object.entries(value)) {
        if (!is(id) || !isObject(rules)) { bad.push(`${id} isn't ${what}`); continue; }
        const right: Loose = {};
        for (const [field, v] of Object.entries(rules)) {
          const why = own(fields, field) ? fields[field](v) : "isn't a setting";
          if (why) bad.push(`${id} ${field} ${why}`);
          else right[field] = v;
        }
        group[id] = right;
      }
      good[key] = group;
      continue;
    }
    const why = own(FIELDS, key) ? FIELDS[key as keyof typeof FIELDS](value) : "isn't a setting";
    if (why) bad.push(`${key} ${why}`);
    else good[key] = value;
  }
  return { good, bad };
}

function merge(base: Loose, patch: Loose): Loose {
  const out: Loose = { ...base, ...patch };
  for (const key of Object.keys(GROUPS)) {
    const group: Loose = { ...((base[key] as Loose) ?? {}) };
    for (const [id, fields] of Object.entries((patch[key] as Loose) ?? {})) group[id] = { ...((group[id] as Loose) ?? {}), ...(fields as Loose) };
    if (Object.keys(group).length) out[key] = group;
  }
  return out;
}

/** Listener is what everyone has without paying, and only it is free. */
function pricesMakeSense(config: MembershipConfig): string | null {
  if (config.plans.listener.cents !== 0) return "Listener has to stay free.";
  for (const [id, s] of Object.entries(config.voiceServices)) {
    // Selling below cost would be a mistake in the settings, not an offer.
    if (s.priceMicros > 0 && s.priceMicros < s.listMicros) return `${id} would be sold for less than NEON pays.`;
  }
  for (const tier of PAID_TIERS) if (config.plans[tier].cents < 50) return `${config.plans[tier].name} needs a price of at least $0.50.`;
  return null;
}

function stored(raw: string | null | undefined): Loose {
  if (!raw) return {};
  try {
    return sift(JSON.parse(raw)).good;
  } catch {
    return {};
  }
}

/** The settings in force. A stored value that isn't right counts as not set. */
export function parseMembershipConfig(raw: string | null | undefined): MembershipConfig {
  return merge(DEFAULT_MEMBERSHIPS as unknown as Loose, stored(raw)) as unknown as MembershipConfig;
}

/** A change to the settings: what to store, or why it can't be. */
export function changeMembershipConfig(raw: string | null | undefined, patch: unknown): { value: string; config: MembershipConfig } | { error: string } {
  const { good, bad } = sift(patch);
  if (bad.length) return { error: `${bad.join(". ")}.` };
  const value = JSON.stringify(merge(stored(raw), good));
  const config = parseMembershipConfig(value);
  const wrong = pricesMakeSense(config);
  return wrong ? { error: wrong } : { value, config };
}
