import { bytesToHex } from "@/lib/hex";

export type ApiTokenScope = "read_only" | "read_write";

export function newApiToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `npt_${bytesToHex(bytes)}`;
}

export function bearerToken(header: string | null): string | null {
  const match = /^Bearer (npt_[0-9a-f]{64})$/i.exec(header || "");
  return match?.[1] ?? null;
}

export async function tokenHash(token: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return bytesToHex(digest);
}

export function scopeAllows(scope: ApiTokenScope, method: string): boolean {
  return scope === "read_write" || ["GET", "HEAD", "OPTIONS"].includes(method);
}

// Human label for a stored token scope, for pickers and token lists.
// Unknown values pass through unchanged so a future scope still renders.
export function scopeLabel(scope: string): string {
  if (scope === "read_write") return "Read and write";
  if (scope === "read_only") return "Read only";
  return scope;
}

// Live-session participation a member (or a member's agent token) performs for
// itself. Exact match on purpose: session creation, status changes and
// participant moderation under /api/live stay owner-only.
const LIVE_SELF_SERVICE = /^\/api\/live\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(join|leave|heartbeat|turns|speak)$/i;

// Paths any signed-in user (member or owner) may mutate without being an owner:
// the community subscriptions, a user's own device/token management, and
// their own participation in live sessions.
export function isSelfServicePath(pathname: string): boolean {
  return (
    pathname === "/api/subscriptions" ||
    pathname.startsWith("/api/subscriptions/") ||
    pathname === "/api/me/tokens" ||
    pathname.startsWith("/api/me/tokens/") ||
    pathname === "/api/me" ||
    // Your own Settings. The routes that need the website itself refuse app keys.
    /^\/api\/me\/(?:profile|avatar|preferences|confirm|email|sessions|push-token)$/.test(pathname) ||
    // NEON Live chat: subscribers post their own messages (postChat checks access).
    pathname === "/api/live/channel/chat" ||
    // NEON Glow: confirming your own Google Play purchase.
    pathname === "/api/billing/play/verify" ||
    // Community message board: any signed-in user may start threads and reply.
    pathname === "/api/forum/threads" ||
    pathname.startsWith("/api/forum/") ||
    // Buying and managing your own plan on the website (the routes refuse app keys).
    pathname === "/api/billing/stripe/checkout" ||
    pathname === "/api/billing/stripe/portal" ||
    pathname === "/api/billing/stripe/credit" ||
    LIVE_SELF_SERVICE.test(pathname)
  );
}

// The in-app show creator: any signed-in user may make their own shows and
// episodes. Each route checks that the caller owns the show (owners may act on
// any show), and creation and generation are capped by lib/limits.ts. Audio
// uploads to an episode stay owner-only: only the JSON "make the audio" call
// is a creator action.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CREATOR_POSTS = [
  /^\/api\/shows\/spec$/,
  /^\/api\/shows\/four-questions$/,
  new RegExp(`^/api/shows/${UUID}/generate$`, "i"),
  new RegExp(`^/api/runs/${UUID}/(cancel|resume)$`, "i"),
];
const CREATOR_AUDIO = new RegExp(`^/api/episodes/${UUID}/audio$`, "i");
// Episode art: upload (POST, a picture) or go back to the show's cover (DELETE).
// The route checks the caller owns the episode's show.
const CREATOR_EPISODE_ART = new RegExp(`^/api/episodes/${UUID}/artwork$`, "i");
// Show settings from the app: replace the show's setup (PUT spec) and its cover
// (POST/DELETE artwork). Both routes check the caller owns the show.
const CREATOR_SHOW_SPEC = new RegExp(`^/api/shows/${UUID}/spec$`, "i");
// The same setup, changed one line at a time.
const CREATOR_SHOW_LINES = new RegExp(`^/api/shows/${UUID}/lines$`, "i");
// May other websites show this show's player? (PUT embeds)
const CREATOR_EMBEDS = new RegExp(`^/api/shows/${UUID}/embeds$`, "i");
const CREATOR_SHOW_ART = new RegExp(`^/api/shows/${UUID}/artwork$`, "i");

// Cloned voices: add (POST), hear (POST .../preview) or remove (DELETE) a
// show's own cloned voices. The routes check the caller owns the show.
const CREATOR_VOICES = new RegExp(`^/api/shows/${UUID}/voices$`, "i");
const CREATOR_VOICE = new RegExp(`^/api/shows/${UUID}/voices/${UUID}(/preview)?$`, "i");

export function isCreatorPath(pathname: string, method: string, contentType?: string | null): boolean {
  if (CREATOR_EPISODE_ART.test(pathname) || CREATOR_SHOW_ART.test(pathname)) return method === "POST" || method === "DELETE";
  if (CREATOR_SHOW_SPEC.test(pathname) || CREATOR_EMBEDS.test(pathname)) return method === "PUT";
  if (CREATOR_SHOW_LINES.test(pathname)) return method === "PATCH";
  if (CREATOR_VOICES.test(pathname)) return method === "POST";
  if (CREATOR_VOICE.test(pathname)) return pathname.endsWith("/preview") ? method === "POST" : method === "DELETE";
  if (method !== "POST") return false;
  if (CREATOR_POSTS.some((re) => re.test(pathname))) return true;
  return CREATOR_AUDIO.test(pathname) && (contentType || "").toLowerCase().includes("application/json");
}

// Minting tokens needs a browser session: a bearer token may never create
// another token (owner token admin, agent tokens, or the app's browser sign-in).
/** Mutations staff may make (lib/auth.ts runsShows). Everything else stays owner-only. */
export function isStaffPath(pathname: string, method: string): boolean {
  if (/^\/api\/episodes\/[^/]+$/.test(pathname)) return method === "PATCH" || method === "DELETE";
  // Show settings (title, setup, schedule, voice). Never deleting a show.
  if (/^\/api\/shows\/[^/]+$/.test(pathname)) return method === "PATCH";
  // Rockefeller's example scripts for the writer.
  if (/^\/api\/writer-examples\/[^/]+$/.test(pathname)) return method === "PUT";
  if (method !== "POST") return false;
  return (
    /^\/api\/episodes\/[^/]+\/(audio|regenerate|fact-check\/fix)$/.test(pathname) ||
    /^\/api\/shows\/[^/]+\/generate$/.test(pathname) ||
    /^\/api\/runs\/[^/]+\/cancel$/.test(pathname) ||
    pathname === "/api/fact-check/bench" ||
    /^\/api\/staff\/moderation\/(hide|restore|mute)$/.test(pathname)
  );
}

export function bearerForbiddenPath(pathname: string, method: string): boolean {
  return (
    pathname === "/api/tokens" ||
    pathname.startsWith("/api/tokens/") ||
    // The machines' keys are made and switched off on the website only.
    pathname === "/api/machines" ||
    pathname.startsWith("/api/machines/") ||
    (method === "POST" && (pathname === "/api/me/tokens" || pathname === "/api/me/tokens/connect"))
  );
}

// Whether a bearer-token request is allowed, mirroring the cookie-session policy:
// reads need only read-capable scope; mutations need read_write AND are owner-only,
// except the self-service carve-out (so a member's mobile token can follow/unfollow
// and manage its own tokens but cannot drive owner-only APIs).
export function bearerRequestAllowed(opts: {
  scope: ApiTokenScope;
  role: string;
  ownerApproved: boolean;
  method: string;
  pathname: string;
  contentType?: string | null;
}): boolean {
  if (!scopeAllows(opts.scope, opts.method)) return false;
  if (["GET", "HEAD", "OPTIONS"].includes(opts.method)) return true;
  if (isSelfServicePath(opts.pathname)) return true;
  if (isCreatorPath(opts.pathname, opts.method, opts.contentType)) return true;
  if (opts.role === "staff" && isStaffPath(opts.pathname, opts.method)) return true;
  return opts.role === "owner" && opts.ownerApproved === true;
}
