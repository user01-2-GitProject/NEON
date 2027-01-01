// What the account part of Settings saves: who signs in, the email, the time
// zone, notifications, and logging out everywhere.
import { roleForEmail, storedRole } from "@/lib/auth";
import type { Sql } from "@/lib/db";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/**
 * The account a Google sign-in opens. The Google account's own id comes first:
 * it stays the same after someone changes their NEON email. The role always
 * follows the address on the NEON account.
 */
export async function googleUser(db: SqlFn, googleEmail: string, sub: string | null): Promise<{ id: string; email: string; role: string }> {
  const [linked] = sub ? ((await db`select id, email from users where google_sub = ${sub} limit 1`) as { id: string; email: string }[]) : [];
  if (linked) {
    const role = roleForEmail(linked.email);
    await db`update users set password_hash = null, role = ${storedRole(role)}, owner_approved = true where id = ${linked.id}`;
    return { ...linked, role };
  }
  const role = roleForEmail(googleEmail);
  const [user] = (await db`
    insert into users (email, password_hash, role, owner_approved, google_sub)
    values (${googleEmail}, null, ${storedRole(role)}, true, ${sub})
    on conflict (email) do update set
      password_hash = null,
      role = excluded.role,
      owner_approved = true,
      google_sub = coalesce(users.google_sub, excluded.google_sub)
    returning id
  `) as { id: string }[];
  return { id: user.id, email: googleEmail, role };
}

/** Whether a website sign-in still counts, and the address its account has now. Null: no such account. */
export async function sessionState(db: SqlFn, userId: string, signedInAt: unknown): Promise<{ ended: boolean; email: string } | null> {
  const [row] = (await db`select email, sessions_ended_at from users where id = ${userId} limit 1`) as { email: string; sessions_ended_at: string | null }[];
  if (!row) return null;
  // Sign-ins from before we wrote the time down count as older than any logout.
  const since = typeof signedInAt === "number" ? signedInAt : 0;
  return { ended: Boolean(row.sessions_ended_at) && since <= Date.parse(row.sessions_ended_at!), email: row.email };
}

/** Logs out every browser and every phone. Agents' keys stay: they are switched off one by one. */
export async function logOutEverywhere(db: Sql, userId: string, now: () => number = Date.now): Promise<void> {
  const at = new Date(now()).toISOString();
  await db.transaction((tx) => [
    tx`update users set sessions_ended_at = ${at} where id = ${userId}`,
    tx`update api_tokens set revoked_at = ${at} where created_by = ${userId} and label like 'mobile:%' and revoked_at is null`,
    tx`delete from app_connect_codes where user_id = ${userId}`,
  ]);
}

export type Preferences = { timezone: string | null; notifications: boolean };

export async function getPreferences(db: SqlFn, userId: string): Promise<Preferences> {
  const [row] = (await db`select timezone, notifications_off from users where id = ${userId} limit 1`) as { timezone: string | null; notifications_off: number }[];
  return { timezone: row?.timezone ?? null, notifications: !Number(row?.notifications_off ?? 0) };
}

/** A time zone we can use, null for "the browser's own", or undefined when it isn't one. */
export function parseTimeZone(raw: unknown): string | null | undefined {
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string" || raw.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(raw)) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: raw });
    return raw;
  } catch {
    return undefined;
  }
}

export async function savePreferences(db: Sql, userId: string, p: Partial<Preferences>): Promise<void> {
  if (p.timezone !== undefined) await db`update users set timezone = ${p.timezone} where id = ${userId}`;
  if (p.notifications === undefined) return;
  const off = !p.notifications;
  await db.transaction((tx) => [
    tx`update users set notifications_off = ${off} where id = ${userId}`,
    // On again brings back the phones that "off" silenced.
    off
      ? tx`update push_tokens set revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where user_id = ${userId} and revoked_at is null`
      : tx`update push_tokens set revoked_at = null where user_id = ${userId}`,
  ]);
}

/** Why this account can't move to that address, or null. */
export function emailChangeBlock(oldEmail: string, newEmail: string): string | null {
  if (oldEmail === newEmail) return "That's already your email.";
  // Owner and staff powers come from the address itself.
  if (roleForEmail(oldEmail) !== "member") return "This is a NEON owner or staff account. Its email is set in the website's own configuration.";
  if (roleForEmail(newEmail) !== "member") return "That address can't be used here.";
  return null;
}

/** Moves the account to a new address. False when another account has it. */
export async function changeEmail(db: Sql, userId: string, oldEmail: string, newEmail: string): Promise<boolean> {
  const taken = async () => ((await db`select id from users where email = ${newEmail} limit 1`) as unknown[]).length > 0;
  if (await taken()) return false;
  try {
    await db.transaction((tx) => [
      tx`update users set email = ${newEmail} where id = ${userId} and email = ${oldEmail}`,
      tx`update or ignore subscriptions set subscriber_email = ${newEmail} where subscriber_email = ${oldEmail}`,
      tx`delete from subscriptions where subscriber_email = ${oldEmail}`,
      // An answer the new address already gave stands.
      tx`update or ignore email_list set email = ${newEmail} where email = ${oldEmail}`,
      tx`delete from email_list where email = ${oldEmail}`,
      tx`delete from email_login_codes where email = ${oldEmail}`,
      tx`delete from app_connect_codes where user_id = ${userId}`,
    ]);
  } catch (e) {
    if (await taken()) return false;
    throw e;
  }
  return true;
}
