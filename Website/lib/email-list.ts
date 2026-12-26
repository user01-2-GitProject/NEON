// The list of people who get an email about the next big project. Sign-up
// adds them unless they uncheck the pre-checked box, and leaving takes one click:
// from the link in an email (no sign-in), or from a button on the site.
// NEON only keeps the list; nothing here sends email.

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** The exact words people agree to. Saved with each yes, so keep it in step with what the page shows. */
export const CONSENT_TEXT = "Keep my email and tell me about the next big project from the people behind NEON.";

export const EMAIL_CHOICES_PATH = "/email-choices";
export type EmailChoice = "on" | "off";

const SOURCES = ["sign-up", "home", "settings", "privacy", "email-choices", "email-link"] as const;
export type EmailSource = (typeof SOURCES)[number];
export function emailSource(raw: unknown): EmailSource {
  return SOURCES.find((s) => s === raw) ?? "email-choices";
}

/** Their answer so far, or null when they've never been asked. */
export async function getEmailChoice(db: SqlFn, email: string): Promise<EmailChoice | null> {
  const rows = (await db`select status from email_list where email = ${email.toLowerCase()} limit 1`) as { status: EmailChoice }[];
  return rows[0]?.status ?? null;
}

export async function joinEmailList(db: SqlFn, email: string, source: EmailSource): Promise<void> {
  await db`
    insert into email_list (email, status, source, consent_text, opted_in_at)
    values (${email.toLowerCase()}, 'on', ${source}, ${CONSENT_TEXT}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (email) do update set
      status = 'on', source = excluded.source, consent_text = excluded.consent_text, opted_in_at = excluded.opted_in_at
    where email_list.status = 'off'
  `;
}

/** "No thanks" or "take me off", from someone signed in. Remembered, so they aren't asked again. */
export async function leaveEmailList(db: SqlFn, email: string, source: EmailSource): Promise<void> {
  await db`
    insert into email_list (email, status, source, opted_out_at)
    values (${email.toLowerCase()}, 'off', ${source}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (email) do update set status = 'off', source = excluded.source, opted_out_at = excluded.opted_out_at
    where email_list.status = 'on'
  `;
}

/** Take a typed address off without signing in. An address that isn't on the list is left alone (nothing is stored). */
export async function removeTypedEmail(db: SqlFn, email: string): Promise<void> {
  await db`
    update email_list set status = 'off', source = 'email-choices', opted_out_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where email = ${email.toLowerCase()} and status = 'on'
  `;
}

const TOKEN_RE = /^[0-9a-f]{32}$/;

/** The one-click link in an email. False when the link isn't one of ours. */
export async function setChoiceByToken(db: SqlFn, token: unknown, choice: EmailChoice): Promise<boolean> {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return false;
  const found = (await db`select email from email_list where token = ${token} limit 1`) as { email: string }[];
  if (!found[0]) return false;
  if (choice === "on") await joinEmailList(db, found[0].email, "email-link");
  else await leaveEmailList(db, found[0].email, "email-link");
  return true;
}

// ---------------------------------------------------------------------------
// The box on the sign-up page. Google sign-in leaves the site and comes back,
// so the answer waits in a short-lived cookie that only the sign-in route sees.

export const SIGNUP_COOKIE = "neon_email_ask";
export const SIGNUP_COOKIE_PATH = "/api/auth";

export function signupCookie(ticked: boolean | null): string {
  const base = `${SIGNUP_COOKIE}=${ticked ? "1" : "0"}; path=${SIGNUP_COOKIE_PATH}; samesite=lax`;
  return ticked === null ? `${base}; max-age=0` : `${base}; max-age=900`;
}

/** Leaving the box empty is a "no", but never takes off someone who already said yes. */
export async function applySignupChoice(db: SqlFn, email: string, cookie: string | undefined): Promise<void> {
  if (cookie === "1") await joinEmailList(db, email, "sign-up");
  else if (cookie === "0" && (await getEmailChoice(db, email)) === null) await leaveEmailList(db, email, "sign-up");
}

// ---------------------------------------------------------------------------
// The owner's copy of the list.

export async function countEmailList(db: SqlFn): Promise<number> {
  const rows = (await db`select count(*) as n from email_list where status = 'on'`) as { n: number }[];
  return Number(rows[0]?.n ?? 0);
}

// Quotes for CSV, and a leading ' on anything a spreadsheet would run as a formula.
const cell = (v: string | null) => {
  const s = v ?? "";
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/**
 * Everyone who is on the list right now, with their own opt-out links:
 * opt_out_link goes in the email's text, one_click_url in its
 * List-Unsubscribe header (RFC 8058, what Gmail's own button calls).
 */
export async function emailListCsv(db: SqlFn, origin: string): Promise<string> {
  const rows = (await db`
    select email, token, source, consent_text, opted_in_at from email_list where status = 'on' order by opted_in_at
  `) as { email: string; token: string; source: string; consent_text: string | null; opted_in_at: string | null }[];
  const lines = rows.map((r) =>
    [r.email, r.opted_in_at, r.source, r.consent_text, `${origin}${EMAIL_CHOICES_PATH}?t=${r.token}`, `${origin}/api/email-list?t=${r.token}`].map(cell).join(","),
  );
  return ["email,said_yes_at,where,agreed_to,opt_out_link,one_click_url", ...lines].join("\r\n") + "\r\n";
}
