// Asks OpenRouter about both keys: does each one work, and do they spend from
// the same account? Two keys on one account share one balance, so moving from
// one to the other wouldn't help. Asking costs nothing. OpenRouter doesn't tell
// an ordinary key the account's balance, so that isn't here.
import { KEY_INFO_URL } from "@/lib/openrouter-alert";

export interface KeyCheck {
  state: "works" | "refused" | "no_answer" | "none";
  /** Dollars this key has spent today (UTC). */
  spent_today: number | null;
  /** Dollars left under the key's own spending limit; null when it has none. */
  limit_left: number | null;
  /** The account has never bought credit. */
  never_paid: boolean;
}

export interface KeysCheck {
  main: KeyCheck;
  backup: KeyCheck;
  /** Null when OpenRouter didn't say. */
  same_account: boolean | null;
}

const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function checkKey(key: string | null, fetchImpl: typeof fetch): Promise<KeyCheck & { account: string | null }> {
  const nothing = { spent_today: null, limit_left: null, never_paid: false, account: null };
  if (!key) return { state: "none", ...nothing };
  try {
    const res = await fetchImpl(KEY_INFO_URL, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
    if (res.status === 401 || res.status === 403) return { state: "refused", ...nothing };
    const { data } = (await res.json()) as { data?: Record<string, unknown> };
    if (!res.ok || !data) return { state: "no_answer", ...nothing };
    // An organization's key spends the organization's money, whoever made it.
    const account = data.organization_id ? `org ${data.organization_id}` : data.creator_user_id ? `user ${data.creator_user_id}` : null;
    return { state: "works", spent_today: number(data.usage_daily), limit_left: number(data.limit_remaining), never_paid: data.is_free_tier === true, account };
  } catch {
    return { state: "no_answer", ...nothing };
  }
}

export async function checkKeys(keys: { primary: string | null; backup: string | null }, fetchImpl: typeof fetch = fetch): Promise<KeysCheck> {
  const [{ account: a, ...main }, { account: b, ...backup }] = await Promise.all([checkKey(keys.primary, fetchImpl), checkKey(keys.backup, fetchImpl)]);
  const same_account = keys.primary && keys.primary === keys.backup ? true : a && b ? a === b : null;
  return { main, backup, same_account };
}
