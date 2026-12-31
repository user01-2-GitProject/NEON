// When the main OpenRouter key can't pay any more, the website moves to the
// backup key by itself (Jimmy, Dec 31, 2026: "we need it to swap over to the
// other one when it runs out"). Every request to OpenRouter goes through
// openRouterSend(), which does nothing at all until OpenRouter answers that the
// key is out of credit. Then:
//
//   - the same request is sent once more on the backup key, so nothing is lost;
//   - the switch in Settings moves to the backup, once, however many requests
//     fail together, and the owners get one email (lib/openrouter-alert.ts);
//   - if the backup is out as well, nothing moves and the owners are told.
//
// A run that takes a while holds on to the key it began with. If that key has
// been swapped or replaced since, its request goes on with the one in use now.
//
// It only ever goes from main to backup. Going back is the owner's button.
// A busy model, a rate limit, a bad request or an outage is none of this.

import { sql, type Query } from "@/lib/db";
import { KEY_OUT_SETTING, KEY_SLOT_BY_SETTING, KEY_SLOT_CHANGED_SETTING, KEY_SLOT_SETTING, pickOpenRouterKey } from "@/lib/openrouter-key";
import { KEY_ALERT_SETTING, sendOwedKeyAlert, type KeyAlert } from "@/lib/openrouter-alert";
import { liveAgentKey } from "@/lib/live-providers";
import { getSettings } from "@/lib/settings";
import { captureServerException } from "@/sentry.server.config";

type Send = (url: string, init: RequestInit) => Promise<Response>;

/** Tell the owners again after this long if everything is still out of credit. */
const REMIND_MS = 6 * 60 * 60_000;
/** The longest a crowded key is waited for. */
const MAX_WAIT_S = 10;

const BUDGETS = ["openrouter_key_limit", "openrouter_workspace_budget", "openrouter_guardrail_budget"];

/**
 * Why OpenRouter wouldn't take this key, or null when the key isn't the problem.
 * (openrouter.ai/docs/api/reference/limits, "Handling 402 errors")
 *   empty:   the account's balance can't cover the request.
 *   limit:   the key, or a budget set on it, has spent all it may.
 *   crowded: too many paid requests at once for the balance. It passes.
 */
export async function keyRefusal(res: Response): Promise<"empty" | "limit" | "crowded" | null> {
  if (res.status !== 402 && res.status !== 403) return null;
  const text = await (res.clone?.() ?? res).text().catch(() => "");
  let error: { message?: unknown; metadata?: { limit_source?: unknown; provider_name?: unknown } | null } = {};
  try {
    error = JSON.parse(text).error ?? {};
  } catch {
    // Not JSON: the status says enough.
  }
  const source = String(error.metadata?.limit_source ?? "");
  if (source === "openrouter_in_flight_budget") return "crowded";
  if (BUDGETS.includes(source)) return "limit";
  // The model's maker turned it down, not OpenRouter.
  if (!source && error.metadata?.provider_name) return null;
  if (/key limit exceeded/i.test(String(error.message ?? ""))) return "limit";
  return res.status === 402 ? "empty" : null;
}

const keyOf = (init: RequestInit) => /^Bearer (.+)$/.exec(new Headers(init.headers).get("authorization") ?? "")?.[1] ?? null;

function withKey(init: RequestInit, key: string): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${key}`);
  return { ...init, headers: Object.fromEntries(headers) };
}

type Tx = (strings: TemplateStringsArray, ...values: unknown[]) => Query;

// Both of the transactions below begin with the alert, which carries an id of
// its own and is only saved when the rest should happen. Every later step asks
// for that exact alert, so of all the requests that fail together only one does
// anything, even when they fail in the same millisecond.
const whenMine = (tx: Tx, alert: string, key: string, value: string, at: string) => tx`
  insert into app_settings (key, value, updated_at)
  select ${key}, ${value}, ${at} where (select value from app_settings where key = ${KEY_ALERT_SETTING}) = ${alert}
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`;

const newAlert = (kind: KeyAlert["kind"], reason: KeyAlert["reason"], at: string) =>
  JSON.stringify({ kind, reason, at, id: crypto.randomUUID() } satisfies KeyAlert);

/** Moves the switch to the backup. False when it was there already, or when an
 * owner used it after this request began: their choice stands. */
async function moveToBackup(startedAt: string, reason: KeyAlert["reason"]): Promise<boolean> {
  const at = new Date().toISOString();
  const alert = newAlert("swapped", reason, at);
  const [mine] = await sql.transaction((tx) => [
    tx`
      insert into app_settings (key, value, updated_at)
      select ${KEY_ALERT_SETTING}, ${alert}, ${at}
      where not exists (select 1 from app_settings where key = ${KEY_SLOT_SETTING} and (value = 'backup' or updated_at >= ${startedAt}))
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
      returning key`,
    whenMine(tx, alert, KEY_SLOT_SETTING, "backup", at),
    whenMine(tx, alert, KEY_SLOT_CHANGED_SETTING, at, at),
    whenMine(tx, alert, KEY_SLOT_BY_SETTING, "auto", at),
    tx`delete from app_settings where key = ${KEY_OUT_SETTING} and (select value from app_settings where key = ${KEY_ALERT_SETTING}) = ${alert}`,
  ]);
  return mine.length > 0;
}

/** Notes that there is no credit left to run on. False when the owners were
 * told less than REMIND_MS ago. */
async function noteNoCredit(kind: "both_out" | "backup_out" | "no_backup", reason: KeyAlert["reason"]): Promise<boolean> {
  const now = Date.now();
  const at = new Date(now).toISOString();
  const alert = newAlert(kind, reason, at);
  const [mine] = await sql.transaction((tx) => [
    tx`
      insert into app_settings (key, value, updated_at)
      select ${KEY_ALERT_SETTING}, ${alert}, ${at}
      where not exists (select 1 from app_settings where key = ${KEY_OUT_SETTING} and value >= ${new Date(now - REMIND_MS).toISOString()})
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
      returning key`,
    whenMine(tx, alert, KEY_OUT_SETTING, at, at),
  ]);
  return mine.length > 0;
}

/** Runs the bookkeeping, then the alert. Neither may ever cost the caller its answer. */
async function tellOwners(note: () => Promise<boolean>): Promise<void> {
  try {
    if (await note()) await sendOwedKeyAlert();
  } catch (err) {
    captureServerException(err, "openrouter backup key");
  }
}

/** The whole answer, read now, so the time an alert takes can't cut it off. */
async function whole(res: Response): Promise<Response> {
  const body = await res.arrayBuffer();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The same sender, with the backup key behind it. */
export function openRouterSend(send: Send): Send {
  /** Sends it, and once more after a wait when the key is only crowded. */
  const ask = async (url: string, init: RequestInit) => {
    const first = await send(url, init);
    const why = await keyRefusal(first);
    if (why !== "crowded") return { res: first, why };
    const wait = Number(first.headers?.get("retry-after") ?? 2);
    await pause(Math.min(Number.isFinite(wait) ? Math.max(wait, 0) : 2, MAX_WAIT_S) * 1000);
    const res = await send(url, init);
    return { res, why: await keyRefusal(res) };
  };

  return async (url, init) => {
    const held = url.startsWith("https://openrouter.ai/") ? keyOf(init) : null;
    if (!held) return send(url, init);
    const startedAt = new Date().toISOString();
    let { res, why } = await ask(url, init);
    if (!why) return res;

    const keys = pickOpenRouterKey(await getSettings(), process.env);
    let key = held;
    if (key !== keys.apiKey) {
      // LIVE can have a key of its own (lib/live-providers.ts). Not ours to swap.
      if (key !== keys.primary && key !== keys.backup && key === (await liveAgentKey().catch(() => null))) return res;
      if (!keys.apiKey) return res;
      key = keys.apiKey;
      ({ res, why } = await ask(url, withKey(init, key)));
      if (!why) return res;
    }

    if (why === "crowded") {
      // There is money left, just not for this many at once: only this request
      // goes to the backup, and the switch stays where it is.
      if (key === keys.backup || !keys.backup) return res;
      const spare = await ask(url, withKey(init, keys.backup));
      return spare.why ? res : spare.res;
    }

    const reason = why;
    if (keys.slot === "backup" || !keys.backup) {
      res = await whole(res);
      const kind = keys.slot !== "backup" ? "no_backup" : held === keys.primary ? "both_out" : "backup_out";
      await tellOwners(() => noteNoCredit(kind, reason));
      return res;
    }

    let spare: Response;
    try {
      const answer = await ask(url, withKey(init, keys.backup));
      if (answer.why === "empty" || answer.why === "limit") {
        res = await whole(res);
        await tellOwners(() => noteNoCredit("both_out", reason));
        return res;
      }
      spare = await whole(answer.res);
    } catch (err) {
      // The backup had a bad moment. The main key is out all the same.
      await tellOwners(() => moveToBackup(startedAt, reason));
      throw err;
    }
    await tellOwners(() => moveToBackup(startedAt, reason));
    return spare;
  };
}
