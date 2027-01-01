// Sign-in for the NEON mobile app: browser sign-in codes (PKCE) and email codes.
// Everything here takes the db and side effects as arguments so it can be
// tested without Workers.
import { newApiToken, tokenHash } from "@/lib/api-tokens";
import { effectiveRole, roleForEmail, storedRole } from "@/lib/auth";
import { bytesToHex } from "@/lib/hex";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type SignInResult = { status: number; body: Record<string, unknown> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const CONNECT_CODE_TTL_MS = 5 * 60_000;
export const EMAIL_CODE_TTL_MS = 10 * 60_000;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODES_PER_HOUR = 5;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** PKCE S256: base64url(sha256(verifier)). */
export async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(await sha256(verifier));
}

const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;

export function validChallenge(raw: unknown): string | null {
  return typeof raw === "string" && CHALLENGE_RE.test(raw) ? raw : null;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Upsert the user and mint a read_write device token. Existing users keep their
// stored role; only brand-new users get roleForEmail (owner list).
export async function mintAppToken(
  db: SqlFn,
  email: string,
  genToken: () => string = newApiToken,
): Promise<{ token: string; email: string; role: string; userId: string }> {
  const users = (await db`
    insert into users (email, role)
    values (${email}, ${storedRole(roleForEmail(email))})
    on conflict (email) do update set email = excluded.email
    returning id, role
  `) as { id: string; role: string }[];
  const token = genToken();
  await db`
    insert into api_tokens (token_hash, label, scope, created_by)
    values (${await tokenHash(token)}, ${"mobile:" + email}, ${"read_write"}, ${users[0].id})
  `;
  return { token, email, role: effectiveRole(users[0].role, email), userId: users[0].id };
}

// ---------------------------------------------------------------------------
// Browser sign-in (/mobile-connect): one-time code + PKCE.

export async function createConnectCode(
  db: SqlFn,
  userId: string,
  email: string,
  challenge: string,
  now: () => number = Date.now,
): Promise<string> {
  const code = "nac_" + bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(now() + CONNECT_CODE_TTL_MS).toISOString();
  await db`
    insert into app_connect_codes (code_hash, user_id, email, challenge, expires_at)
    values (${await tokenHash(code)}, ${userId}, ${email}, ${challenge}, ${expires})
  `;
  return code;
}

export async function exchangeConnectCode(
  db: SqlFn,
  input: { code: unknown; verifier: unknown },
  opts: { now?: () => number; genToken?: () => string } = {},
): Promise<SignInResult> {
  const { code, verifier } = input;
  if (typeof code !== "string" || !/^nac_[0-9a-f]{64}$/.test(code) || typeof verifier !== "string" || !VERIFIER_RE.test(verifier)) {
    return { status: 400, body: { error: "The sign-in didn't come through. Start again from the app." } };
  }
  const nowIso = new Date((opts.now ?? Date.now)()).toISOString();
  // Burn the code first (single use, even if the verifier turns out wrong).
  const rows = (await db`
    update app_connect_codes set used_at = ${nowIso}
    where code_hash = ${await tokenHash(code)} and used_at is null and expires_at > ${nowIso}
    returning email, challenge
  `) as { email: string; challenge: string }[];
  const row = rows[0];
  if (!row) return { status: 401, body: { error: "That sign-in has expired. Start again from the app." } };
  if (!timingSafeEqual(await pkceChallenge(verifier), row.challenge)) {
    return { status: 401, body: { error: "That sign-in didn't start on this device. Start again from the app." } };
  }
  const minted = await mintAppToken(db, row.email, opts.genToken);
  return { status: 200, body: { token: minted.token, email: minted.email, role: minted.role } };
}

// ---------------------------------------------------------------------------
// Email codes.

export function randomSixDigits(): string {
  // Rejection sampling keeps every code equally likely.
  const max = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0];
    if (n < max) return String(n % 1_000_000).padStart(6, "0");
  }
}

async function emailCodeHash(email: string, code: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret || "neon-email-code"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${email}:${code}`));
  return bytesToHex(new Uint8Array(sig));
}

export type SendCodeEmail = (to: string, code: string) => Promise<void>;

export async function requestEmailCode(
  db: SqlFn,
  rawEmail: unknown,
  opts: { send: SendCodeEmail | null; secret: string; now?: () => number; genCode?: () => string },
): Promise<SignInResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { status: 400, body: { error: "Enter a valid email address." } };
  if (!opts.send) return { status: 503, body: { error: "Email sign-in isn't switched on yet. Use Google for now." } };
  const now = (opts.now ?? Date.now)();
  const hourAgo = new Date(now - 3_600_000).toISOString();
  const recent = (await db`
    select count(*) as n from email_login_codes where email = ${email} and created_at > ${hourAgo}
  `) as { n: number }[];
  if (Number(recent[0]?.n ?? 0) >= EMAIL_CODES_PER_HOUR) {
    return { status: 429, body: { error: "Too many codes sent to that address. Try again in an hour." } };
  }
  const code = (opts.genCode ?? randomSixDigits)();
  // A new code replaces any earlier one still waiting.
  await db`update email_login_codes set used_at = ${new Date(now).toISOString()} where email = ${email} and used_at is null`;
  await db`
    insert into email_login_codes (email, code_hash, expires_at, created_at)
    values (${email}, ${await emailCodeHash(email, code, opts.secret)}, ${new Date(now + EMAIL_CODE_TTL_MS).toISOString()}, ${new Date(now).toISOString()})
  `;
  try {
    await opts.send(email, code);
  } catch {
    return { status: 502, body: { error: "We couldn't send the email just now. Try again in a minute." } };
  }
  return { status: 200, body: { ok: true } };
}

export async function verifyEmailCode(
  db: SqlFn,
  input: { email: unknown; code: unknown },
  opts: { secret: string; now?: () => number; genToken?: () => string },
): Promise<SignInResult> {
  const email = normalizeEmail(input.email);
  const code = typeof input.code === "string" ? input.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) return { status: 400, body: { error: "Enter the 6-digit code from the email." } };
  const nowIso = new Date((opts.now ?? Date.now)()).toISOString();
  const rows = (await db`
    select id, code_hash, attempts from email_login_codes
    where email = ${email} and used_at is null and expires_at > ${nowIso}
    order by created_at desc limit 1
  `) as { id: string; code_hash: string; attempts: number }[];
  const row = rows[0];
  const expired = { status: 401, body: { error: "That code has expired. Ask for a new one." } };
  if (!row) return expired;
  if (Number(row.attempts) >= EMAIL_CODE_MAX_ATTEMPTS) {
    await db`update email_login_codes set used_at = ${nowIso} where id = ${row.id}`;
    return { status: 429, body: { error: "Too many wrong codes. Ask for a new one." } };
  }
  if (!timingSafeEqual(await emailCodeHash(email, code, opts.secret), row.code_hash)) {
    const left = EMAIL_CODE_MAX_ATTEMPTS - Number(row.attempts) - 1;
    await db`
      update email_login_codes set attempts = attempts + 1,
        used_at = case when attempts + 1 >= ${EMAIL_CODE_MAX_ATTEMPTS} then ${nowIso} else used_at end
      where id = ${row.id}
    `;
    return { status: 401, body: { error: left > 0 ? "That code isn't right. Check the email and try again." : "Too many wrong codes. Ask for a new one." } };
  }
  // Conditional update so two racing requests can't both use one code.
  const used = (await db`
    update email_login_codes set used_at = ${nowIso} where id = ${row.id} and used_at is null returning id
  `) as { id: string }[];
  if (!used[0]) return expired;
  const minted = await mintAppToken(db, email, opts.genToken);
  return { status: 200, body: { token: minted.token, email: minted.email, role: minted.role } };
}

// Revoke the bearer token the app is signing out with.
export async function revokeBearerToken(db: SqlFn, rawToken: string): Promise<boolean> {
  const rows = (await db`
    update api_tokens set revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where token_hash = ${await tokenHash(rawToken)} and revoked_at is null
    returning id
  `) as { id: string }[];
  return rows.length > 0;
}

// Drop codes nobody used (called from the hourly cron).
export async function purgeExpiredSignInCodes(db: SqlFn, now: () => number = Date.now): Promise<void> {
  const cutoff = new Date(now() - 24 * 3_600_000).toISOString();
  await db`delete from app_connect_codes where expires_at < ${cutoff}`;
  await db`delete from email_login_codes where expires_at < ${cutoff}`;
  await db`delete from account_codes where expires_at < ${cutoff}`;
}
