import { newApiToken, tokenHash, type ApiTokenScope } from "@/lib/api-tokens";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type MeToken = {
  id: string;
  label: string;
  scope: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export function parseAgentTokenInput(body: unknown): { label: string; scope: ApiTokenScope } | null {
  if (!body || typeof body !== "object") return null;
  const input = body as { label?: unknown; scope?: unknown };
  if (typeof input.label !== "string" || typeof input.scope !== "string") return null;
  const label = input.label.trim();
  if (label.length < 1 || label.length > 40) return null;
  if (input.scope !== "read_only" && input.scope !== "read_write") return null;
  return { label, scope: input.scope };
}

export async function createAgentToken(
  db: SqlFn,
  userId: string,
  label: string,
  scope: ApiTokenScope,
  genToken: () => string = newApiToken,
): Promise<{ id: string; label: string; scope: ApiTokenScope; token: string }> {
  const token = genToken();
  const storedLabel = "agent:" + label;
  const rows = (await db`
    insert into api_tokens (token_hash, label, scope, created_by)
    values (${await tokenHash(token)}, ${storedLabel}, ${scope}, ${userId})
    returning id, label, scope
  `) as { id: string; label: string; scope: ApiTokenScope }[];
  return { ...rows[0], token };
}

// List the caller's own API tokens. Always scoped to created_by = userId so a
// caller can never see another user's tokens.
export async function listMyTokens(db: SqlFn, userId: string): Promise<MeToken[]> {
  return (await db`
    select id, label, scope, created_at, last_used_at, revoked_at
    from api_tokens
    where created_by = ${userId}
    order by created_at desc
  `) as MeToken[];
}

// Revoke one of the caller's own tokens. Scoped to created_by = userId so a
// caller can never revoke another user's token. Revoke = set revoked_at,
// never delete the row. Returns false when nothing matched (not mine / already
// revoked / unknown id).
export async function revokeMyToken(db: SqlFn, userId: string, id: string): Promise<boolean> {
  const rows = (await db`
    update api_tokens set revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${id} and created_by = ${userId} and revoked_at is null
    returning id
  `) as { id: string }[];
  return rows.length > 0;
}

// Revoke every active token the caller owns ("sign out all devices").
// Returns how many were revoked.
export async function revokeAllMyTokens(db: SqlFn, userId: string): Promise<number> {
  const rows = (await db`
    update api_tokens set revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where created_by = ${userId} and revoked_at is null
    returning id
  `) as { id: string }[];
  return rows.length;
}

// Deep-link targets the browser sign-in may hand a one-time code to.
// Production: only the NEON app's own scheme (neonpodcasts://). Expo Go links
// (exp://, exps://) can point at any host, so a crafted link could ship the
// code to a stranger's dev server; they're refused unless ALLOW_EXPO_GO_SIGN_IN
// is "1" (local development only) and even then only for private-network hosts.
export const APP_SCHEME = "neonpodcasts:";

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function allowedAppRedirect(raw: unknown, env: Record<string, string | undefined> = process.env): string | null {
  if (typeof raw !== "string" || raw.length > 500) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol === APP_SCHEME) return raw;
  if ((url.protocol === "exp:" || url.protocol === "exps:") && env.ALLOW_EXPO_GO_SIGN_IN === "1") {
    return isPrivateHost(url.hostname) ? raw : null;
  }
  return null;
}

export function withParam(redirect: string, key: string, value: string): string {
  const url = new URL(redirect);
  url.searchParams.set(key, value);
  return url.toString();
}

// Mint a read_write token for the caller's own device ("Sign in with browser").
// Takes the precomputed hash: the caller keeps the raw token for the redirect.
export async function createMyDeviceToken(
  db: SqlFn,
  userId: string,
  email: string,
  hash: string,
): Promise<void> {
  await db`
    insert into api_tokens (token_hash, label, scope, created_by)
    values (${hash}, ${"mobile:" + email}, ${"read_write"}, ${userId})
  `;
}
