import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

const emailList = (v: string | undefined) => (v || "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);

// STAFF_EMAILS (e.g. Rockefeller, NEON's agent) run the schedule: publish,
// hold, pull and upload episodes, start or cancel runs, use the fact-check
// bench. Never Settings, billing, keys or other people's accounts.
export function roleForEmail(email: string): "owner" | "staff" | "member" {
  const e = email.trim().toLowerCase();
  if (emailList(process.env.OWNER_EMAILS).includes(e)) return "owner";
  return emailList(process.env.STAFF_EMAILS).includes(e) ? "staff" : "member";
}

// The users table only allows 'owner' or 'member' (a check constraint), so
// staff are stored as members and recognised by address, like owners are.
export const storedRole = (role: string): "owner" | "member" => (role === "owner" ? "owner" : "member");

/** Privileged roles must still be on the configured allowlists. A stale
 * stored owner role must never keep an old key or session privileged. */
export function effectiveRole(stored: string | null | undefined, email: string | null | undefined): string {
  const configured = email ? roleForEmail(email) : "member";
  if (configured === "staff") return "staff";
  return stored === "owner" && configured === "owner" ? "owner" : "member";
}

/** An approved owner, or staff: may run shows and episodes for the network. */
export function runsShows(caller: { role?: string | null; ownerApproved?: boolean | null }): boolean {
  return (caller.role === "owner" && caller.ownerApproved === true) || caller.role === "staff";
}

export function verifiedGoogleEmail(profile: unknown): string | null {
  if (!profile || typeof profile !== "object") return null;
  const { email, email_verified } = profile as { email?: unknown; email_verified?: unknown };
  if (email_verified !== true || typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export function validOwnerSecret(input: string): boolean {
  const expected = process.env.OWNER_SIGNUP_SECRET;
  if (!expected || !input) return false;

  // Prevent timing attacks by comparing SHA-256 hashes of both values.
  // This ensures constant-time comparison regardless of input length
  // and prevents leaking the secret length via timing side-channels.
  const expectedHash = createHash("sha256").update(expected).digest();
  const inputHash = createHash("sha256").update(input).digest();
  return timingSafeEqual(expectedHash, inputHash);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hex] = stored.split(":");
  if (!/^[0-9a-f]{32}$/.test(salt || "") || !/^[0-9a-f]{128}$/.test(hex || "")) return false;
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  return timingSafeEqual(actual, Buffer.from(hex, "hex"));
}
