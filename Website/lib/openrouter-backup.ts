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
// It only ever goes from main to backup. Going back is the owner's button.
// A busy model, a rate limit, a bad request or an outage is none of this.

import { sql, type Query } from "@/lib/db";
import { KEY_OUT_SETTING, KEY_SLOT_BY_SETTING, KEY_SLOT_CHANGED_SETTING, KEY_SLOT_SETTING, pickOpenRouterKey } from "@/lib/openrouter-key";
import { KEY_ALERT_SETTING, sendOwedKeyAlert, type KeyAlert } from "@/lib/openrouter-alert";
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
  if (BUDGETS.includes(source) || /key limit exceeded/i.test(String(error.message ?? ""))) return "limit";
  if (res.status !== 402) return null;
  // The model's maker turned it down, not OpenRouter.
  return !source && error.metadata?.provider_name ? null : "empty";
}

const keyOf = (init: RequestInit) => /^Bearer (.+)$/.exec(new Headers(init.headers).get("authorization") ?? "")?.[1] ?? null;

function withKey(init: RequestInit, key: string): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${key}`);
  return { ...init, headers: Object.fromEntries(headers) };
}

type Tx = (strings: TemplateStringsArray, ...values: unknown[]) => Query;

const isOpenRouter = (url: string) => url.startsWith("https://openrouter.ai/");

/** Saves a setting in the same transaction as the row it depends on, and only
 * when that row was written at `at`: by us, just now. */
const alongside = (tx: Tx, dependsOn: string, at: string, key: string, value: string) => tx`
  insert into app_settings (key, value, updated_at)
  select ${key}, ${value}, ${at} where (select updated_at from app_settings where key = ${dependsOn}) = ${at}
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`;

/** Moves the switch to the backup. False when it was there already, or when an
 * owner used it after this request began: their choice stands. */
async function moveToBackup(startedAt: string, reason: KeyAlert["reason"]): Promise<boolean> {
  const at = new Date().toISOString();
  const [moved] = await sql.transaction((tx) => [
    tx`
      insert into app_settings (key, value, updated_at) values (${KEY_SLOT_SETTING}, 'backup', ${at})
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
        where app_settings.value <> 'backup' and app_settings.updated_at < ${startedAt}
      returning key`,
    alongside(tx, KEY_SLOT_SETTING, at, KEY_SLOT_CHANGED_SETTING, at),
    alongside(tx, KEY_SLOT_SETTING, at, KEY_SLOT_BY_SETTING, "auto"),
    alongside(tx, KEY_SLOT_SETTING, at, KEY_ALERT_SETTING, JSON.stringify({ kind: "swapped", reason, at } satisfies KeyAlert)),
    tx`delete from app_settings where key = ${KEY_OUT_SETTING} and (select updated_at from app_settings where key = ${KEY_SLOT_SETTING}) = ${at}`,
  ]);
  return moved.length > 0;
}

/** Notes that there is no credit left to run on. False when the owners were
 * told less than REMIND_MS ago. */
async function noteNoCredit(kind: "both_out" | "no_backup", reason: KeyAlert["reason"]): Promise<boolean> {
  const now = Date.now();
  const at = new Date(now).toISOString();
  const [noted] = await sql.transaction((tx) => [
    tx`
      insert into app_settings (key, value, updated_at) values (${KEY_OUT_SETTING}, ${at}, ${at})
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
        where app_settings.value < ${new Date(now - REMIND_MS).toISOString()}
      returning key`,
    alongside(tx, KEY_OUT_SETTING, at, KEY_ALERT_SETTING, JSON.stringify({ kind, reason, at } satisfies KeyAlert)),
  ]);
  return noted.length > 0;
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
  return async (url, init) => {
    const startedAt = new Date().toISOString();
    let res = await send(url, init);
    const key = isOpenRouter(url) ? keyOf(init) : null;
    let why = key ? await keyRefusal(res) : null;
    if (!why) return res;

    const keys = pickOpenRouterKey(await getSettings(), process.env);
    const onBackup = key === keys.backup;
    // LIVE can have a key of its own (lib/live-providers.ts). Not ours to swap.
    if (!onBackup && key !== keys.primary) return res;

    if (why === "crowded") {
      const wait = Number(res.headers?.get("retry-after") ?? 2);
      await pause(Math.min(Number.isFinite(wait) ? Math.max(wait, 0) : 2, MAX_WAIT_S) * 1000);
      res = await send(url, init);
      why = await keyRefusal(res);
      if (!why) return res;
    }

    if (why === "crowded") {
      // There is money left, just not for this many at once: only this request
      // goes to the backup, and the switch stays where it is.
      if (onBackup || !keys.backup) return res;
      const spare = await send(url, withKey(init, keys.backup));
      return (await keyRefusal(spare)) ? res : spare;
    }

    const reason = why;
    if (onBackup) {
      res = await whole(res);
      await tellOwners(() => noteNoCredit("both_out", reason));
      return res;
    }
    if (!keys.backup) {
      res = await whole(res);
      await tellOwners(() => noteNoCredit("no_backup", reason));
      return res;
    }

    let spare: Response;
    try {
      spare = await send(url, withKey(init, keys.backup));
      const spareWhy = await keyRefusal(spare);
      if (spareWhy === "empty" || spareWhy === "limit") {
        res = await whole(res);
        await tellOwners(() => noteNoCredit("both_out", reason));
        return res;
      }
      spare = await whole(spare);
    } catch (err) {
      // The backup had a bad moment. The main key is out all the same.
      await tellOwners(() => moveToBackup(startedAt, reason));
      throw err;
    }
    await tellOwners(() => moveToBackup(startedAt, reason));
    return spare;
  };
}
