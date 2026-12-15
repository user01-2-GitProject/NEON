type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
import { imageInfo, COVER_MAX_BYTES } from "@/lib/cover-upload";

export type UserProfile = {
  id: string;
  email: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

export const DISPLAY_NAME_MAX = 60;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_]{1,28}[a-z0-9])?$/i;

function normalizeOptionalText(value: unknown, max: number): string | null | "invalid" {
  if (value == null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  if (trimmed.length > max) return "invalid";
  return trimmed;
}

export function parseDisplayName(value: unknown): string | null | { error: string } {
  const normalized = normalizeOptionalText(value, DISPLAY_NAME_MAX);
  if (normalized === "invalid") return { error: `Display name must be ${DISPLAY_NAME_MAX} characters or less.` };
  return normalized;
}

export function parseUsername(value: unknown): string | null | { error: string } {
  if (value == null) return null;
  if (typeof value !== "string") return { error: "Username must be text." };
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length < USERNAME_MIN || trimmed.length > USERNAME_MAX) {
    return { error: `Username must be ${USERNAME_MIN}-${USERNAME_MAX} characters.` };
  }
  if (!USERNAME_RE.test(trimmed)) {
    return { error: "Username can use letters, numbers, and underscores, and must start/end with a letter or number." };
  }
  return trimmed.toLowerCase();
}

export function avatarPath(updatedAt: string | Date | null | undefined): string | null {
  if (!updatedAt) return null;
  const ms = new Date(updatedAt).getTime();
  if (!Number.isFinite(ms)) return null;
  return `/api/me/avatar?u=${ms.toString(36)}`;
}

export async function getUserProfile(db: SqlFn, userId: string): Promise<UserProfile | null> {
  try {
    const rows = (await db`
      select id, email, display_name, username, avatar_updated_at
      from users where id = ${userId}
      limit 1
    `) as { id: string; email: string; display_name: string | null; username: string | null; avatar_updated_at: string | null }[];
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      display_name: row.display_name,
      username: row.username,
      avatar_url: avatarPath(row.avatar_updated_at),
    };
  } catch (err) {
    // Before migration 023, profile columns do not exist. Anything else is a
    // real failure; hiding it would show a blank profile and invite the user
    // to overwrite their saved name.
    if (!isMissingSchemaError(err)) throw err;
    const rows = (await db`select id, email from users where id = ${userId} limit 1`) as { id: string; email: string }[];
    const row = rows[0];
    if (!row) return null;
    return { id: row.id, email: row.email, display_name: null, username: null, avatar_url: null };
  }
}

/** Both Postgres codes and SQLite/D1 errors can reach these handlers. */
function dbErrorParts(err: unknown): { code: string; errcode: number | null; message: string } {
  const e = (typeof err === "object" && err ? err : {}) as {
    code?: unknown;
    errcode?: unknown;
    sqlite_errorcode?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  const cause = (typeof e.cause === "object" && e.cause ? e.cause : {}) as { message?: unknown };
  const errcode = [e.errcode, e.sqlite_errorcode].find((n): n is number => typeof n === "number") ?? null;
  return {
    code: typeof e.code === "string" ? e.code : "",
    errcode,
    message: [e.message, cause.message].filter((m): m is string => typeof m === "string").join(" "),
  };
}

/** True when the profile columns/table haven't been migrated yet. */
export function isMissingSchemaError(err: unknown): boolean {
  const { code, message } = dbErrorParts(err);
  return code === "42703" || code === "42P01" || /no such column|no such table/i.test(message);
}

/** True when a unique index rejected the write (Postgres 23505, SQLite 2067). */
export function isUniqueViolation(err: unknown): boolean {
  const { code, errcode, message } = dbErrorParts(err);
  return code === "23505" || errcode === 2067 || /unique constraint failed|duplicate key value/i.test(message);
}

export async function saveUserProfile(
  db: SqlFn,
  userId: string,
  input: { display_name: string | null; username: string | null },
): Promise<UserProfile | { error: string; status: number }> {
  try {
    const rows = (await db`
      update users
      set display_name = ${input.display_name}, username = ${input.username}
      where id = ${userId}
      returning id, email, display_name, username, avatar_updated_at
    `) as { id: string; email: string; display_name: string | null; username: string | null; avatar_updated_at: string | null }[];
    const row = rows[0];
    if (!row) return { error: "User not found.", status: 404 };
    return {
      id: row.id,
      email: row.email,
      display_name: row.display_name,
      username: row.username,
      avatar_url: avatarPath(row.avatar_updated_at),
    };
  } catch (err) {
    if (isUniqueViolation(err)) return { error: "That username is already taken.", status: 409 };
    if (isMissingSchemaError(err)) {
      return { error: "Profile fields aren't available yet (database migration needed).", status: 503 };
    }
    throw err;
  }
}

export function checkAvatar(buf: Buffer): { contentType: "image/png" | "image/jpeg" } | { error: string } {
  if (!buf.length) return { error: "That file is empty. Pick a picture to upload." };
  if (buf.length > COVER_MAX_BYTES) {
    return { error: "That picture is over 4 MB. Save it as a JPG (or a smaller PNG) and try again." };
  }
  const info = imageInfo(buf);
  if (!info) return { error: "That isn't a JPG or PNG picture." };
  if (info.cmyk) return { error: "This JPG uses print (CMYK) colours. Save it in RGB and try again." };
  if (info.width < 64 || info.height < 64) return { error: "Profile picture must be at least 64×64 pixels." };
  if (info.width > 4096 || info.height > 4096) return { error: "Profile picture is too large. Use an image 4096 pixels or smaller." };
  return { contentType: info.contentType };
}
