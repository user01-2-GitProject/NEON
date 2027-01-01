// The email owners get when an OpenRouter key runs out of credit. What to say is
// saved first (app_settings.openrouter_key_alert, by lib/openrouter-backup.ts)
// and removed only once it has gone out, so an email that fails is tried again every
// hour (app/api/cron/dispatch).

import { sql } from "@/lib/db";
import { plainMailer } from "@/lib/email";
import { activeSlot, pickOpenRouterKey } from "@/lib/openrouter-key";
import { withRequestTimeout } from "@/lib/request-timeout";
import { getSettings } from "@/lib/settings";
import { captureServerException } from "@/sentry.server.config";

export const KEY_ALERT_SETTING = "openrouter_key_alert";
export const KEY_INFO_URL = "https://openrouter.ai/api/v1/key";
/** An alert nobody could be sent for this long is dropped. */
const GIVE_UP_MS = 48 * 60 * 60_000;
/** Whoever started sending this long ago has died. */
const SENDING_MS = 5 * 60_000;

export interface KeyAlert {
  /** swapped: on the backup now. both_out: neither key has credit.
   * backup_out: on the backup, and it is out. Nobody asked the main key.
   * no_backup: the main key is out and there is no other. */
  kind: "swapped" | "both_out" | "backup_out" | "no_backup";
  /** No balance left, or a spending limit reached. */
  reason: "empty" | "limit";
  at: string;
  id: string;
  /** The owners still to be told. Everyone when missing. */
  to?: string[];
  /** Someone started sending it then. */
  sending?: string;
}

export interface KeySpend {
  /** What OpenRouter says the key has spent, in dollars. */
  today: number | null;
  week: number | null;
  /** What NEON logged for making episodes in the last 24 hours. */
  episodes: number | null;
}

const parts = { mailer: plainMailer as () => ReturnType<typeof plainMailer>, fetchImpl: ((u, i) => fetch(u, i)) as typeof fetch };
/** Stand-ins for tests. */
export function useAlertParts(given: Partial<typeof parts>): void {
  Object.assign(parts, given);
}

const money = (usd: number) => `$${usd.toFixed(2)}`;
const when = (iso: string) =>
  `${new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} Eastern`;

/** Dec 22: another program emptied the main key in a few hours. These numbers
 * are here so that shows. */
function spendLines(spend: KeySpend): string[] {
  const { today, week, episodes } = spend;
  const lines: string[] = [];
  if (today !== null) lines.push(`OpenRouter says the main key spent ${money(today)} today${week !== null ? ` and ${money(week)} this week` : ""}.`);
  if (episodes !== null) lines.push(`NEON's episodes cost ${money(episodes)} in the last 24 hours.`);
  if (today !== null && episodes !== null && today > 1 && today > episodes * 3) {
    lines.push("That is far more than the episodes cost, so something other than NEON may be using the main key.");
  } else if (lines.length) {
    lines.push("If the balance dropped by more than that, something other than NEON used it.");
  }
  return lines;
}

export function keyAlertEmail(alert: KeyAlert, spend: KeySpend, onBackup: boolean, siteUrl: string): { subject: string; text: string } {
  const settings = `${siteUrl}/settings`;
  const ranOut = alert.reason === "limit" ? "reached its spending limit" : "ran out of credit";
  const write = (subject: string, ...blocks: string[][]) => ({ subject, text: blocks.filter((b) => b.length).map((b) => b.join(" ")).join("\n\n") });

  if (alert.kind === "swapped") {
    return write(
      "NEON is on the backup OpenRouter key now",
      [`The main OpenRouter key ${ranOut} on ${when(alert.at)}, so the website moved to the backup key by itself. Shows keep being made.`],
      spendLines(spend),
      [`To go back, add credit to the main key on openrouter.ai, then press "Swap back to main key" under "OpenRouter key track" at ${settings}. The website won't go back by itself.`],
    );
  }
  if (alert.kind === "no_backup") {
    return write(
      "NEON's OpenRouter key is out of credit",
      [`The main OpenRouter key ${ranOut} on ${when(alert.at)}, and there is no backup key saved. New episodes can't be written until this is fixed.`],
      spendLines(spend),
      [`Add credit on openrouter.ai, or save a backup key at ${settings}.`],
    );
  }
  if (alert.kind === "backup_out") {
    return write(
      "NEON's backup OpenRouter key is out of credit",
      [`The backup OpenRouter key ${ranOut} on ${when(alert.at)}, and the website is running on it. New episodes can't be written until this is fixed.`],
      spendLines(spend),
      [`If the main key has credit, press "Swap back to main key" under "OpenRouter key track" at ${settings}. If not, add credit to the backup and the website carries on by itself.`],
    );
  }
  return write(
    "Both of NEON's OpenRouter keys are out of credit",
    [`Neither OpenRouter key could pay on ${when(alert.at)}. New episodes can't be written until one has credit.`],
    spendLines(spend),
    onBackup
      ? [`The website is on the backup key. Add credit to that one and it carries on by itself. Or add credit to the main key and press "Swap back to main key" at ${settings}.`]
      : ["Add credit to either key on openrouter.ai and the website carries on by itself."],
    ["If both keys belong to the same OpenRouter account, they share one balance, so adding credit once covers both."],
  );
}

async function keySpend(mainKey: string | null): Promise<KeySpend> {
  const spend: KeySpend = { today: null, week: null, episodes: null };
  const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  if (mainKey) {
    try {
      const { data } = await withRequestTimeout("OpenRouter key check", async (signal) =>
        (await parts.fetchImpl(KEY_INFO_URL, { headers: { Authorization: `Bearer ${mainKey}` }, signal })).json() as Promise<{ data?: { usage_daily?: unknown; usage_weekly?: unknown } }>, 5_000);
      spend.today = number(data?.usage_daily);
      spend.week = number(data?.usage_weekly);
    } catch {
      // The email is worth sending without it.
    }
  }
  try {
    const rows = await sql`select coalesce(sum(usd), 0) as usd from llm_calls where created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')`;
    spend.episodes = number(rows[0]?.usd);
  } catch {
    // Same.
  }
  return spend;
}

/** Sends the alert that is waiting, if there is one. Never throws. */
export async function sendOwedKeyAlert(): Promise<void> {
  try {
    const waiting = (await sql`select value from app_settings where key = ${KEY_ALERT_SETTING}`)[0]?.value as string | undefined;
    if (!waiting) return;
    const alert = JSON.parse(waiting) as KeyAlert;
    if (alert.sending && Date.now() - Date.parse(alert.sending) < SENDING_MS) return;
    // Marked first, so two workers never both send it, and kept until it has
    // gone out, so one that dies halfway leaves it for the next hourly pass.
    const marked = JSON.stringify({ ...alert, sending: new Date().toISOString() });
    const mine = await sql`update app_settings set value = ${marked} where key = ${KEY_ALERT_SETTING} and value = ${waiting} returning key`;
    if (!mine.length) return;
    if (!alert.to) captureServerException(new Error(`OpenRouter key out of credit (${alert.kind})`), "openrouter key");

    const owners = alert.to ?? (process.env.OWNER_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean);
    const left = Date.now() - Date.parse(alert.at) > GIVE_UP_MS ? [] : await mailOwners(alert, owners);
    // A newer alert may have taken its place meanwhile: that one stays.
    if (left.length) {
      const { sending: _sent, ...rest } = alert;
      await sql`update app_settings set value = ${JSON.stringify({ ...rest, to: left })} where key = ${KEY_ALERT_SETTING} and value = ${marked}`;
    } else {
      await sql`delete from app_settings where key = ${KEY_ALERT_SETTING} and value = ${marked}`;
    }
  } catch (err) {
    captureServerException(err, "openrouter key alert");
  }
}

/** Emails them all at once. Returns the ones it couldn't reach. */
async function mailOwners(alert: KeyAlert, owners: string[]): Promise<string[]> {
  const settings = await getSettings();
  const mail = keyAlertEmail(
    alert,
    await keySpend(pickOpenRouterKey(settings, process.env).primary),
    activeSlot(settings) === "backup",
    process.env.NEXT_PUBLIC_SITE_URL || "https://needlesslyengineeredonlinenetwork.com",
  );
  const missed = await Promise.all(owners.map(async (to) => {
    try {
      await withRequestTimeout("Email", async () => {
        const send = await parts.mailer();
        if (!send) throw new Error("Email isn't set up here");
        await send(to, mail);
      }, 8_000);
      return null;
    } catch (err) {
      // The address stays out of the report.
      captureServerException(new Error(`OpenRouter key email failed: ${err instanceof Error ? err.name : "error"}`), "openrouter key");
      return to;
    }
  }));
  return missed.filter((to): to is string => to !== null);
}
