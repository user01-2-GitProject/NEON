// The checkers run on OpenRouter's free models. A free model can be busy, slow
// or gone, so every checker request walks this list until one answers. It
// never falls back to a paid one, except for a premium episode: that one never
// waits for free AI, so when all of them are busy the paid writer checks it.
//
// The writer and look-ups run on a cheap paid model instead (Jimmy, Dec 29,
// 2026): the free tier rate-limited hard enough to stall whole episodes.
// Settings (openrouter_model) or OPENROUTER_MODEL can still name another
// writer; the stored free-writer default from Dec 29 maps to the paid one.

import { recordCall, recordFailure } from "@/lib/cost-log";
import { openRouterSend } from "@/lib/openrouter-backup";

import { forMember, freeOnly, memberSend, resources } from "@/lib/resources";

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
/** The old free writer. Settings may still store it as the default. */
export const FREE_WRITER = FREE_MODELS[0];
/** Look-ups take two questions each and a run has 15 minutes, so the fastest. */
export const FREE_RESEARCHER = FREE_MODELS[1];
/** The writer and look-ups: cheap paid, so episodes don't stall on 429s. */
export const WRITER_MODEL = "deepseek/deepseek-v4.1-flash";
export const RESEARCHER_MODEL = WRITER_MODEL;
/** The writer a configured name means: the stored free default is retired. */
export const writerModel = (configured?: string | null): string =>
  // A member's episode never uses the model picked in Settings for NEON's shows:
  // a standard one is written by a free model, a premium one by the paid default.
  forMember() ? (freeOnly() ? FREE_WRITER : WRITER_MODEL) : !configured || configured === FREE_WRITER ? WRITER_MODEL : configured;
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
/** For a premium episode, so the paid writer still gets its turn. */
const PREMIUM_TRY_MS = 60_000;
/** A run has about 15 minutes in all, so one question can't take them. */
const TOTAL_MS = 270_000;
/** All free models share 20 requests a minute. */
const BUSY_WAIT_MS = 15_000;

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

/** Why an answer can't be used, or null when it can. */
async function trouble(res: Response, usable: FreeOptions["usable"]): Promise<string | null> {
  if (!res.ok) return String(res.status);
  const data = (await (res.clone?.() ?? res).json().catch(() => null)) as Answer | null;
  const choice = data?.choices?.[0];
  if (data?.error || choice?.error) return "error";
  const text = choice?.message?.content;
  if (!text?.trim()) return "empty";
  if (choice?.finish_reason === "length") return "cut off";
  return usable && !usable(text) ? "unreadable" : null;
}

/** Send a chat request to the free model it names, then to the others until
 * one gives a whole answer (for a premium episode, at last the paid writer).
 * Throws when none does. */
export async function freeFetch(job: string, init: RequestInit, opts: FreeOptions = {}): Promise<Response> {
  const send = openRouterSend(memberSend(opts.send ?? ((u, i) => fetch(u, i))));
  const wait = opts.wait ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  const now = opts.now ?? Date.now;
  const body = JSON.parse(String(init.body)) as Record<string, unknown>;
  const asked = String(body.model);
  const until = now() + TOTAL_MS;
  const failed: string[] = [];
  const premium = resources()?.kind === "premium";
  const others = premium ? [...FREE_MODELS, WRITER_MODEL] : FREE_MODELS;
  for (const id of [asked, ...(opts.only ? [] : others.filter((m) => m !== asked))]) {
    for (let busy = 0; ; busy++) {
      const left = until - now();
      if (left < 5_000) throw new Error(`No free AI model answered in time (${failed.join(", ")}).`);
      const request = requestFor(id, init, body, Math.min(premium ? PREMIUM_TRY_MS : TRY_MS, left));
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
      if (why !== "429" || busy || premium) break;
      // Often the shared limit, which the next model would hit as well.
      await wait(BUSY_WAIT_MS);
    }
  }
  throw new Error(`No free AI model answered (${failed.join(", ")}).`);
}
