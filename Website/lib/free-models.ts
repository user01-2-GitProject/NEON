// The shows run on OpenRouter's free models (Jimmy, Dec 29, 2026: "they should
// cost 0 and keep running"). A free model can be busy, slow or gone, so every
// request walks this list until one answers. It never falls back to a paid one.
//
// To go back to a paid model: put its name in Settings (openrouter_model) or in
// COUNCIL_*_MODEL, REPUTATION_MODEL or OPENROUTER_QA_MODEL. Until Dec 29 these
// were openai/gpt-6-luna for writing and look-ups, anthropic/claude-sonnet-4.5
// for the Scholar, the Lead and the reputation manager, and openai/gpt-4o-mini
// for Quickdraw, script QA and the fact-check fallback.

import { recordCall, recordFailure } from "@/lib/cost-log";

export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

type Effort = "low" | "medium" | "high";
/** Best first, from different makers so one outage or blind spot doesn't take
 * them all. `effort` is how hard it thinks: a slow one thinks less. */
const FREE: { id: string; effort?: Effort }[] = [
  { id: "z-ai/glm-5.3:free", effort: "low" },
  { id: "prime-intellect/intellect-4:free", effort: "low" },
  { id: "nvidia/nemotron-3.5-super-vl:free", effort: "low" },
  { id: "particle-ai/particle-1:free" },
  { id: "google/gemma-4-31b-it:free" },
  { id: "nvidia/nemotron-3.5-lightning:free", effort: "medium" },
];
export const FREE_MODELS = FREE.map((m) => m.id);
/** The writer, and anything without a seat of its own. */
export const FREE_WRITER = FREE_MODELS[0];
/** Look-ups take two questions each and a run has 15 minutes, so the fastest. */
export const FREE_RESEARCHER = FREE_MODELS[1];
/** The checkers sit on other models than the writer: nobody marks their own work. */
export const FREE_CHECKERS = { quickdraw: FREE_MODELS[3], scholar: FREE_MODELS[1], lead: FREE_MODELS[2] };

/** For answers that must be a JSON object. */
export function holdsJson(text: string): boolean {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  try {
    return start !== -1 && end > start && typeof JSON.parse(text.slice(start, end + 1)) === "object";
  } catch {
    return false;
  }
}

export const isFree = (model: unknown): model is string => typeof model === "string" && model.endsWith(":free");

/** Thinking counts against the limit, and tokens cost nothing here. */
const MIN_TOKENS = 16_000;
const TRY_MS = 150_000;
/** A run has about 15 minutes in all, so one question can't take them. */
const TOTAL_MS = 270_000;
/** All free models share 20 requests a minute. */
const BUSY_WAIT_MS = 15_000;
/** A model that is busy, down or silent is asked last for this long. On Dec 29
 * four of the six were busy at once: asking them each time would use up the
 * 15 minutes an episode has. */
const REST_MS = 5 * 60_000;
const resting = new Map<string, number>();
/** For tests. */
export const wakeAll = () => resting.clear();

/** Who to ask, in order. A checker's stand-in comes from the other end of the
 * list than a writer's, so they aren't the same model when many are busy. */
function lineUp(job: string, asked: string, now: number): string[] {
  const others = FREE_MODELS.filter((m) => m !== asked);
  if (["council", "factcheck", "qa", "reputation"].includes(job)) others.reverse();
  const all = [asked, ...others];
  const rests = (m: string) => (resting.get(m) ?? 0) > now;
  return [...all.filter((m) => !rests(m)), ...all.filter(rests)];
}

type Send = (url: string, init: RequestInit) => Promise<Response>;
type Answer = { error?: { message?: string }; choices?: { finish_reason?: string; error?: { message?: string }; message?: { content?: string } }[] };

export interface FreeOptions {
  send?: Send;
  /** Is this answer in the right shape? If not, the next model is asked. */
  usable?: (text: string) => boolean;
  /** Ask only the model named: for a panel, where a stand-in would vote twice. */
  only?: boolean;
  /** Stand-ins for the clock, for tests. */
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

function requestFor(id: string, init: RequestInit, body: Record<string, unknown>, ms: number): RequestInit {
  const { temperature: _t, reasoning: _r, ...rest } = body;
  const effort = FREE.find((m) => m.id === id)?.effort;
  return {
    ...init,
    signal: AbortSignal.timeout(ms),
    body: JSON.stringify({
      ...rest,
      model: id,
      max_tokens: Math.max(Number(body.max_tokens) || 0, MIN_TOKENS),
      ...(effort ? { reasoning: { effort } } : {}),
    }),
  };
}

const TOO_FAST = "429, over 20 a minute";
const OWN_ANSWER = ["empty", "cut off", "unreadable", TOO_FAST];

/** Why an answer can't be used, or null when it can. */
async function trouble(res: Response, usable: FreeOptions["usable"]): Promise<string | null> {
  if (!res.ok) {
    if (res.status !== 429) return String(res.status);
    // Our own limit a minute, or this model's maker being busy?
    return /per-min/i.test(await (res.clone?.() ?? res).text().catch(() => "")) ? TOO_FAST : "429";
  }
  const data = (await (res.clone?.() ?? res).json().catch(() => null)) as Answer | null;
  const choice = data?.choices?.[0];
  if (data?.error || choice?.error) return "error";
  const text = choice?.message?.content;
  if (!text?.trim()) return "empty";
  if (choice?.finish_reason === "length") return "cut off";
  return usable && !usable(text) ? "unreadable" : null;
}

/** Send a chat request to the free model it names, then to the others until
 * one gives a whole answer. Throws when none does. */
export async function freeFetch(job: string, init: RequestInit, opts: FreeOptions = {}): Promise<Response> {
  const send: Send = opts.send ?? ((u, i) => fetch(u, i));
  const wait = opts.wait ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  const now = opts.now ?? Date.now;
  const body = JSON.parse(String(init.body)) as Record<string, unknown>;
  const asked = String(body.model);
  const until = now() + TOTAL_MS;
  const failed: string[] = [];
  for (const id of opts.only ? [asked] : lineUp(job, asked, now())) {
    for (let busy = 0; ; busy++) {
      const left = until - now();
      if (left < 5_000) throw new Error(`No free AI model answered in time (${failed.join(", ")}).`);
      const request = requestFor(id, init, body, Math.min(TRY_MS, left));
      let why: string | null;
      try {
        const res = await send(OPENROUTER_CHAT_URL, request);
        why = await trouble(res, opts.usable);
        if (!why) {
          await recordCall(job, request, res);
          return res;
        }
      } catch (err) {
        why = err instanceof Error && /time|abort/i.test(`${err.name} ${err.message}`) ? "timed out" : "no connection";
      }
      failed.push(`${id} ${why}`);
      await recordFailure(job, id, why);
      if (!OWN_ANSWER.includes(why)) resting.set(id, now() + REST_MS);
      if (why !== TOO_FAST || busy) break;
      // The next model would hit the shared limit as well.
      await wait(BUSY_WAIT_MS);
    }
  }
  throw new Error(`No free AI model answered (${failed.join(", ")}).`);
}
