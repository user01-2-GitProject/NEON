// Second lock behind Cloudflare Access: the Worker checks the Access JWT itself,
// so a mis-set Access policy or a stray route can't expose the page.
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface AccessEnv {
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ALLOWED_EMAILS: string;
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function teamUrl(domain: string): string {
  const d = domain.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return `https://${d}`;
}

export type AccessResult = { ok: true; email: string } | { ok: false; reason: string };

export async function checkAccess(request: Request, env: AccessEnv): Promise<AccessResult> {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return { ok: false, reason: "Access is not configured yet" };
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, reason: "No Access login" };

  const issuer = teamUrl(env.ACCESS_TEAM_DOMAIN);
  let jwks = jwksCache.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksCache.set(issuer, jwks);
  }
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD });
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    const allowed = env.ALLOWED_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (!email || !allowed.includes(email)) return { ok: false, reason: "Not on the allow list" };
    return { ok: true, email };
  } catch {
    return { ok: false, reason: "Access login is invalid or expired" };
  }
}
