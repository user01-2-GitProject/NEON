// "Is it really you?" before an email change or a deletion. NEON keeps no
// passwords (people sign in with Google or an emailed code), so a 6-digit code
// sent to their address does that job.
import { normalizeEmail, randomSixDigits, EMAIL_CODE_MAX_ATTEMPTS, EMAIL_CODE_TTL_MS, EMAIL_CODES_PER_HOUR } from "@/lib/app-sign-in";
import { bytesToHex } from "@/lib/hex";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
export type CodePurpose = "delete" | "email_old" | "email_new";
export type CodeTarget = { userId: string; purpose: CodePurpose; email: string };
type Mail = (to: string, mail: { subject: string; text: string }) => Promise<void>;
export type Refusal = { status: number; error: string };

async function hashOf(t: CodeTarget, code: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return bytesToHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`account:${t.purpose}:${t.userId}:${t.email}:${code}`))));
}

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

const WHAT: Record<CodePurpose, string> = {
  delete: "delete your NEON account",
  email_old: "change the email on your NEON account",
  email_new: "use this address for your NEON account",
};

export function codeMail(purpose: CodePurpose, code: string) {
  return {
    subject: `${code} is your NEON code to ${WHAT[purpose]}`,
    text: `Your code to ${WHAT[purpose]} is ${code}\n\nIt works for 10 minutes. Never share it. If you didn't ask for this, don't use the code: nothing changes without it.`,
  };
}

/** Sends a code. Null when it went out. */
export async function sendAccountCode(
  db: SqlFn,
  target: CodeTarget,
  opts: { mail: Mail | null; secret: string; now?: () => number; genCode?: () => string },
): Promise<Refusal | null> {
  const email = normalizeEmail(target.email);
  if (!email) return { status: 400, error: "Enter a valid email address." };
  if (!opts.mail || !opts.secret) return { status: 503, error: "We can't send codes from here right now. Write to us and we'll do it for you." };
  const t = { ...target, email };
  const now = (opts.now ?? Date.now)();
  const at = new Date(now).toISOString();
  const recent = (await db`
    select count(*) as n from account_codes where user_id = ${t.userId} and purpose = ${t.purpose} and created_at > ${new Date(now - 3_600_000).toISOString()}
  `) as { n: number }[];
  if (Number(recent[0]?.n ?? 0) >= EMAIL_CODES_PER_HOUR) return { status: 429, error: "Too many codes sent. Try again in an hour." };
  const code = (opts.genCode ?? randomSixDigits)();
  // A new code replaces any earlier one still waiting.
  await db`update account_codes set used_at = ${at} where user_id = ${t.userId} and purpose = ${t.purpose} and used_at is null`;
  await db`
    insert into account_codes (user_id, purpose, email, code_hash, expires_at, created_at)
    values (${t.userId}, ${t.purpose}, ${t.email}, ${await hashOf(t, code, opts.secret)}, ${new Date(now + EMAIL_CODE_TTL_MS).toISOString()}, ${at})
  `;
  try {
    await opts.mail(t.email, codeMail(t.purpose, code));
  } catch {
    return { status: 502, error: "We couldn't send the email just now. Try again in a minute." };
  }
  return null;
}

/** Checks every code, and uses them up only when all of them are right. Null when they are. */
export async function spendAccountCodes(
  db: SqlFn,
  checks: (CodeTarget & { code: unknown })[],
  opts: { secret: string; now?: () => number },
): Promise<Refusal | null> {
  if (!opts.secret) return { status: 503, error: "We can't check codes right now. Try again later." };
  const at = new Date((opts.now ?? Date.now)()).toISOString();
  const ids: string[] = [];
  for (const { code: raw, ...t } of checks) {
    const where = checks.length > 1 ? ` sent to ${t.email}` : "";
    const code = typeof raw === "string" ? raw.trim() : "";
    if (!/^\d{6}$/.test(code)) return { status: 400, error: `Enter the 6-digit code${where || " from the email"}.` };
    // Count the try before looking, so many at once can't get extra guesses.
    const [row] = (await db`
      update account_codes set attempts = attempts + 1
      where user_id = ${t.userId} and purpose = ${t.purpose} and email = ${t.email}
        and used_at is null and expires_at > ${at} and attempts < ${EMAIL_CODE_MAX_ATTEMPTS}
      returning id, code_hash
    `) as { id: string; code_hash: string }[];
    if (!row) return { status: 401, error: `The code${where} has expired or had too many tries. Ask for a new one.` };
    if (!same(await hashOf(t, code, opts.secret), row.code_hash)) return { status: 401, error: `The code${where} isn't right. Check the email and try again.` };
    ids.push(row.id);
  }
  for (const id of ids) {
    const used = (await db`update account_codes set used_at = ${at} where id = ${id} and used_at is null returning id`) as { id: string }[];
    if (!used[0]) return { status: 401, error: "That code was already used. Ask for a new one." };
  }
  return null;
}
